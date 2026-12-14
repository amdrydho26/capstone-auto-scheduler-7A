export type Tab = 'dashboard' | 'buat-jadwal' | 'jadwal' | 'ringkasan'
export type ExportFormat = 'excel' | 'pdf' | 'print'

export interface WorkspaceInfo {
  id: string
  name: string
  type: string
  tahun_akademik: string
  createdAt?: string
}

export interface WorkspaceCard extends WorkspaceInfo {
  courses: number
  schedule: string
  importedFrom: string | null
}

export interface PortalChrome {
  workspace: WorkspaceInfo | null
  workspaces: WorkspaceCard[]
  landingStatus: 'loading' | 'ready' | 'error'
  active: Tab
  canExport: boolean
  updatedAt: string | null
}

export interface PortalController {
  enterWorkspace: (id: string) => void
  deleteWorkspace: (id: string) => void
  openNewWorkspace: () => void
  exitWorkspace: () => void
  switchTab: (tab: Tab) => void
  reload: () => void
  exportSchedule: (format: ExportFormat) => void
  notify: (message: string) => void
  dispose: () => void
}