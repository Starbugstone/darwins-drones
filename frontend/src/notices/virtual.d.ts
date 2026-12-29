declare module 'virtual:notices' {
  const notices: ReturnType<typeof import('./plugin').collect>
  export default notices
}
