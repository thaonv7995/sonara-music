interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  readonly VITE_MEDIA_BASE?: string;
  // Allow access to any additional env variables without type errors.
  readonly [key: string]: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
