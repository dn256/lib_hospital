import { useState } from "nuxt/app"
import { useSupabaseClient } from "./useSupabaseClient"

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

    return { organs, diagnoses, tags, loadAll, addDiagnosis }
}
