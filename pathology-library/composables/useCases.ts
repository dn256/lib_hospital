import { useSupabaseClient } from "./useSupabaseClient"
import { searchSpellings } from "~/utils/pathologySearch"

// An ICD-O code typed as a keyword, whole or without its last part: 82112/3, 8211/3, 82112.
const TYPED_CODE = /^(?:ICD-?O(?:-\d)?\s*:?\s*)?([89]\d{3}[0-9A-Z]?)\s*(?:\/\s*(\d))?\.?$/i

type SearchParams = {
    keyword?: string
    organIds?: number[]
    diagnosisIds?: number[]
    tagIds?: number[]
    status?: ('published' | 'draft' | 'in_review' | 'archived')[]
    limit?: number
    offset?: number
}

export const useCases = () => {
    const supabase = useSupabaseClient()

    const count = async (p: SearchParams) => {
        let query = supabase.from('case_versions')
            .select('id', { count: 'exact', head: true })
            .in('status', p.status || ['published'])
        if (p.organIds) query = query.in('organ_id', p.organIds)

        const { count: countRes, error } = await query
        if (error) throw error
        return countRes
    }

    const searchKeyword = async (p: SearchParams, keyword: string, limit: number, offset: number) => {
        const { data, error } = await supabase.rpc('search_case_versions', {
            p_keyword: keyword,
            p_organ_ids: p.organIds ?? null,
            p_diagnosis_ids: p.diagnosisIds ?? null,
            p_tag_ids: p.tagIds ?? null,
            p_status: p.status ?? ['published'],
            p_limit: limit,
            p_offset: offset
        })
        if (error) throw error
        return data
    }

    // The search index only holds the code written in the name, so look the code column up as well.
    const diagnosesWithCode = async (keyword: string) => {
        const [, stem, behaviour] = keyword.trim().match(TYPED_CODE) ?? []
        if (!stem) return []
        const { data, error } = await supabase.from('diagnoses').select('id')
            .ilike('icdo_code', `%${stem}%${behaviour ? `/%${behaviour}%` : ''}`)
        if (error) throw error
        return (data ?? []).map((row: any) => row.id as number)
    }

    const search = async (p: SearchParams) => {
        const limit = p.limit ?? 50
        const offset = p.offset ?? 0
        const spellings = searchSpellings(p.keyword ?? '')
        const withCode = (await diagnosesWithCode(p.keyword ?? ''))
            .filter((id: number) => !p.diagnosisIds || p.diagnosisIds.includes(id))
        if (spellings.length === 1 && !withCode.length) return searchKeyword(p, spellings[0]!, limit, offset)

        // Read each spelling from the start, then merge in the database's own order
        // (rank, then newest) so that every page follows on from the one before.
        const pages = await Promise.all(spellings.map(keyword => searchKeyword(p, keyword, offset + limit, 0)))
        if (withCode.length) {
            const coded = await searchKeyword({ ...p, diagnosisIds: withCode }, '', offset + limit, 0)
            // Cases with this very code come first.
            pages.unshift((coded ?? []).map((row: any) => ({ ...row, rank: Number.MAX_VALUE })))
        }
        const rows = new Map<string, any>()
        for (const row of pages.flatMap(page => page ?? [])) {
            const known = rows.get(row.version_id)
            if (!known || row.rank > known.rank) rows.set(row.version_id, row)
        }
        return [...rows.values()]
            .sort((a, b) => b.rank - a.rank || Date.parse(b.updated_at) - Date.parse(a.updated_at))
            .slice(offset, offset + limit)
    }

    const latestPublished = async (limit: number) => {
        const { data, error } = await supabase.from('case_versions')
            .select('id, updated_at, organ:organs(name), diagnosis:diagnoses(name, icdo_code)')
            .eq('status', 'published')
            .order('updated_at', { ascending: false })
            .limit(limit)
        if (error) throw error
        return data ?? []
    }

    const createCase = async (payload: { organId: number; diagnosisId: number; description: string; note?: string; publishImmediately?: boolean }) => {
        const { data, error } = await supabase.rpc('create_case_v1', {
            p_organ_id: payload.organId,
            p_diagnosis_id: payload.diagnosisId,
            p_description: payload.description,
            p_note: payload.note ?? null,
            p_publish_immediately: payload.publishImmediately ?? false
        })
        if (error) throw error
        return data as { case_id: string; version_id: string }[]
    }

    const clonePublished = async (caseId: string) => {
        const { data, error } = await supabase.rpc('clone_published_to_draft', { p_case_id: caseId })
        if (error) throw error
        return data as string // new version_id
    }

    // Returns the version that holds the changes: saving a published case creates
    // a draft and leaves the public version as it is.
    const saveVersion = async (versionId: string, payload: { organId: number; diagnosisId: number; description: string; note?: string | null; tagIds: number[] }) => {
        const { data, error } = await supabase.rpc('save_case_version', {
            p_version_id: versionId,
            p_organ_id: payload.organId,
            p_diagnosis_id: payload.diagnosisId,
            p_description: payload.description,
            p_note: payload.note ?? null,
            p_tag_ids: payload.tagIds
        })
        if (error) throw error
        return data as string
    }

    const submitForReview = async (versionId: string) => {
        const { error } = await supabase.rpc('submit_for_review', { p_version_id: versionId })
        if (error) throw error
    }

    const approvePublish = async (versionId: string) => {
        const { error } = await supabase.rpc('approve_and_publish', { p_version_id: versionId })
        if (error) throw error
    }

    const publishNow = async (versionId: string) => {
        const { error } = await supabase.rpc('publish_version', { p_version_id: versionId })
        if (error) throw error
    }

    const returnToDraft = async (versionId: string, reason: string) => {
        const { error } = await supabase.rpc('return_to_draft', { p_version_id: versionId, p_reason: reason })
        if (error) throw error
    }

    const discardDraft = async (versionId: string) => {
        const { error } = await supabase.rpc('discard_draft', { p_version_id: versionId })
        if (error) throw error
    }

    // The public version that replaced an older one, if any.
    const publishedVersionFor = async (versionId: string) => {
        const { data, error } = await supabase.rpc('published_version_for', { p_version_id: versionId })
        if (error) throw error
        return data as string | null
    }

    const archive = async (versionId: string, reason: string) => {
        const { error } = await supabase.rpc('archive_version', { p_version_id: versionId, p_reason: reason })
        if (error) throw error
    }

    const deleteCase = async (caseId: string) => {
        const { error } = await supabase.rpc('delete_case', { p_case_id: caseId })
        if (error) throw error
    }

    return { search, count, latestPublished, createCase, clonePublished, saveVersion, submitForReview, approvePublish, publishNow, returnToDraft, discardDraft, publishedVersionFor, archive, deleteCase }
}
