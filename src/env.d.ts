/// <reference types="@dcloudio/types" />
/// <reference types="miniprogram-api-typings" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, any>, Record<string, any>, any>
  export default component
}

interface UniCloudObjectInstance {
  [method: string]: (...args: any[]) => Promise<any>
}

interface UniCloudUploadFileResult {
  fileID: string
  success?: boolean
}

interface UniCloudGlobal {
  importObject: (
    name: string,
    options?: {
      customUI?: boolean
      errorOptions?: Record<string, any>
    },
  ) => UniCloudObjectInstance
  uploadFile: (options: {
    filePath: string
    cloudPath: string
    cloudPathAsRealPath?: boolean
  }) => Promise<UniCloudUploadFileResult>
  getTempFileURL?: (options: {
    fileList: string[]
  }) => Promise<{
    fileList: Array<{
      fileID: string
      tempFileURL?: string
      download_url?: string
    }>
  }>
}

declare const uniCloud: UniCloudGlobal | undefined
