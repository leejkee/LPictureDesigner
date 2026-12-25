export type ExportResult = 'saved' | 'cancelled' | 'failed' | 'download'

export interface Preferences {
  scriptsEnabled(): boolean
  setScriptsEnabled(enabled: boolean): void
}

export interface FileSystem {
  exportPng(previewUrl: string, filename: string): Promise<ExportResult>
}
