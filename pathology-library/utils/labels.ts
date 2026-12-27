const caseStatusLabels: Record<string, string> = {
  draft: 'Bản nháp',
  in_review: 'Chờ duyệt',
  published: 'Đã xuất bản',
  archived: 'Đã lưu trữ',
}

const roleLabels: Record<string, string> = {
  admin: 'Quản trị viên',
  editor: 'Biên tập viên',
  reviewer: 'Người duyệt',
  viewer: 'Người xem',
}

export const caseStatusLabel = (status?: string | null) => caseStatusLabels[status ?? ''] ?? status ?? ''
export const roleLabel = (role?: string | null) => roleLabels[role || 'viewer'] ?? role ?? ''
