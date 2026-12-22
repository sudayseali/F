
declare namespace Deno {
  export const env: { get(key: string): string | undefined; toObject(): Record<string, string>; };
  export function serve(handler: (req: Request) => Response | Promise<Response>): void;
}
declare module "https://esm.sh/jose@4.15.9" {
  export interface JWTPayload { [propName: string]: unknown; iss?: string; sub?: string; aud?: string | string[]; jti?: string; nbf?: number; exp?: number; iat?: number; role?: string; tv?: unknown; }
  export class SignJWT { constructor(payload: JWTPayload); setProtectedHeader(header: any): this; setIssuedAt(): this; setExpirationTime(t: string): this; sign(key: Uint8Array): Promise<string>; }
  export function jwtVerify(jwt: string, key: Uint8Array, options?: any): Promise<{ payload: JWTPayload }>;
  export function decodeJwt(jwt: string): JWTPayload;
  export function decodeProtectedHeader(jwt: string): Record<string, unknown>;
  export function createRemoteJWKSet(url: URL): any;
}
declare module "https://esm.sh/*" { const x: any; export default x; }
declare module "https://deno.land/*" { const x: any; export default x; }
