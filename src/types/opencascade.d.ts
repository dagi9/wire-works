declare module 'opencascade.js' {
  export function initOpenCascade(): Promise<any>;
}

declare module 'opencascade.js/dist/opencascade.wasm.js' {
  const factory: (options?: { locateFile?: (path: string) => string }) => Promise<any>;
  export default factory;
}

declare module '*.wasm?url' {
  const url: string;
  export default url;
}
