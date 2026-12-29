import { useState } from "nuxt/app"
import { useSupabaseClient } from "./useSupabaseClient"
import { useVietnameseFilter } from "./useVietnameseFilter"
import { diagnosisParts } from "~/utils/diagnosisTitle"

const cleanName = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ')
export const isSameCatalogName = (a: string, b: string) =>
    cleanName(a).toLowerCase() === cleanName(b).toLowerCase()

export const useCatalogs = () => {
    const supabase = useSupabaseClient()
    const { removeDiacritics } = useVietnameseFilter()

    const organs = useState<any[]>('organs', () => [])
    const diagnoses = useState<any[]>('diagnoses', () => [])
    const tags = useState<any[]>('tags', () => [])

    // Supabase returns at most 1000 rows per request, so read every page.
    const fetchAll = async (table: string, columns: string, order = ['id']) => {
        const pageSize = 1000
        const page = (from: number, options?: { count: 'exact' }): Promise<any> => {
            let query: any = supabase.from(table).select(columns, options)
            for (const column of order) query = query.order(column)
            return query.range(from, from + pageSize - 1)
        }

        const first = await page(0, { count: 'exact' })
        if (first.error) throw first.error
        const starts: number[] = []
        for (let from = pageSize; from < (first.count ?? 0); from += pageSize) starts.push(from)
        const rest = await Promise.all(starts.map(from => page(from)))
        return [first, ...rest].flatMap((result) => {
            if (result.error) throw result.error
            return result.data ?? []
        })
    }

    const loadAll = async () => {
        const [o, d, t] = await Promise.all([
            fetchAll('organs', 'id,name,parent_id,is_active'),
            fetchAll('diagnoses', 'id,name,parent_id,icdo_code'),
            fetchAll('tags', 'id,name')
        ])
        organs.value = o
        diagnoses.value = d
        tags.value = t
    }

    // How many cases use each entry, in any version of the case.
    const loadUsage = async () => {
        const [versions, versionTags] = await Promise.all([
            fetchAll('case_versions', 'id,case_id,organ_id,diagnosis_id'),
            fetchAll('case_version_tags', 'version_id,tag_id', ['version_id', 'tag_id'])
        ])
        const caseOf = new Map(versions.map(version => [version.id, version.case_id]))
        const casesPerEntry = (pairs: [number, string][]) => {
            const cases = new Map<number, Set<string>>()
            for (const [entry, caseId] of pairs) cases.set(entry, (cases.get(entry) ?? new Set()).add(caseId))
            return new Map([...cases].map(([entry, ids]) => [entry, ids.size]))
        }
        return {
            organs: casesPerEntry(versions.map(version => [version.organ_id, version.case_id])),
            diagnoses: casesPerEntry(versions.map(version => [version.diagnosis_id, version.case_id])),
            tags: casesPerEntry(versionTags.map(row => [row.tag_id, caseOf.get(row.version_id)]))
        }
    }

    // Organs to offer in a case form: the ones in use, and the one the case already has.
    const organChoices = (currentId?: number | null) =>
        organs.value.filter(organ => organ.is_active !== false || organ.id === currentId)

    const addDiagnosis = async (name: string) => {
        const icdo_code = diagnosisParts(name).icdo || null
        const { data, error } = await supabase.from('diagnoses').insert({ name, icdo_code }).select('id,name,parent_id,icdo_code').single()
        if (error) throw error
        diagnoses.value.push(data)
        return data.id
    }

    // A combobox gives an id, an item, or the text of a diagnosis typed by hand.
    // Create a diagnosis only when no other has that name and the user confirms it.
    const resolveDiagnosisId = async (value: unknown): Promise<number | null> => {
        if (value && typeof value === 'object') return (value as { id: number }).id
        if (typeof value !== 'string') return (value as number | undefined) ?? null
        const name = cleanName(value)
        if (!name) return null

        const sameName = () => diagnoses.value.find(diagnosis => isSameCatalogName(diagnosis.name, name))
        // The list in this tab may be out of date or still loading.
        if (!sameName()) await loadAll()
        const known = sameName()
        if (known) return known.id

        const plain = (text: string) => removeDiacritics(cleanName(text)).toLowerCase()
        const similar = diagnoses.value.find(diagnosis => plain(diagnosis.name) === plain(name))
        if (similar && window.confirm(`Đã có chẩn đoán “${similar.name}”, chỉ khác dấu so với “${name}”. Dùng chẩn đoán đã có?`)) {
            return similar.id
        }
        if (!window.confirm(`Tạo chẩn đoán mới “${name}”?`)) {
            throw new Error('Chưa lưu. Vui lòng chọn một chẩn đoán trong danh sách.')
        }
        return await addDiagnosis(name)
    }

    return { organs, diagnoses, tags, loadAll, loadUsage, organChoices, resolveDiagnosisId }
}
