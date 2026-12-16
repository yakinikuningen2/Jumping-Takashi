// Minimal runtime declarations for the offline TypeScript check. Production uses Deno.
declare const Deno:{env:{get:(name:string)=>string|undefined};serve:(handler:(request:Request)=>Promise<Response>)=>void};
