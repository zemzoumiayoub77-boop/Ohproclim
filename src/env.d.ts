/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** Set by src/middleware.ts after Cloudflare Access verification. */
    admin?: import('@/lib/server/access').Admin;
    /** Public site content for this request (src/lib/server/site.ts getSite). */
    site?: Promise<import('@/lib/server/site').SiteData>;
  }
}
