/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** Set by src/middleware.ts after Cloudflare Access verification. */
    admin?: import('@/lib/server/access').Admin;
  }
}
