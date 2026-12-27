import { useState } from "nuxt/app"
import { useSupabaseClient } from "./useSupabaseClient"

const cleanName = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ')
export const isSameCatalogName = (a: string, b: string) =>
    cleanName(a).toLowerCase() === cleanName(b).toLowerCase()

export const useCatalogs = () => {
    const supabase = useSupabaseClient()

    const organs = useState<any[]>('organs', () => [])
    const diagnoses = useState<any[]>('diagnoses', () => [])
    const tags = useState<any[]>('tags', () => [])

    // Supabase returns at most 1000 rows per request, so read every page.
    const fetchAll = async (table: string, columns: string) => {
        const pageSize = 1000
        const page = (from: number, options?: { count: 'exact' }) => supabase
            .from(table)
            .select(columns, options)
            .order('id')
            .range(from, from + pageSize - 1)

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

    const addDiagnosis = async (name: string) => {
        const { data, error } = await supabase.from('diagnoses').insert({ name }).select('id,name,parent_id,icdo_code').single()
        if (error) throw error
        diagnoses.value.push(data)
        return data.id
    }

    // A combobox gives an id, an item, or the text of a diagnosis typed by hand.
    // Create a diagnosis only when no other has that name.
    const resolveDiagnosisId = async (value: unknown): Promise<number | null> => {
        if (value && typeof value === 'object') return (value as { id: number }).id
        if (typeof value !== 'string') return (value as number | undefined) ?? null
        const name = cleanName(value)
        if (!name) return null

        const known = diagnoses.value.find(diagnosis => isSameCatalogName(diagnosis.name, name))
        if (known) return known.id

        // The list in this tab may be out of date or still loading.
        const { data, error } = await supabase
            .from('diagnoses')
            .select('id,name,parent_id,icdo_code')
            .ilike('name', name.replace(/[\\%_]/g, '\\$&'))
            .order('id')
            .limit(1)
        if (error) throw error
        if (data?.[0]) {
            diagnoses.value.push(data[0])
            return data[0].id
        }
        return await addDiagnosis(name)
    }

    return { organs, diagnoses, tags, loadAll, resolveDiagnosisId }
}
