import { NextResponse, type NextRequest } from "next/server";

/**
 * An address typed or printed with capital letters, such as /Treatments/Botox, leads to the page instead of "not found".
 * It runs only for addresses that hold a capital, and never for a file or for a link that carries someone's own key.
 */
export function proxy(req: NextRequest) {
  const url = req.nextUrl.clone(), plain = url.pathname.toLowerCase();
  if (plain === url.pathname || !PUBLIC.test(plain)) return NextResponse.next();
  url.pathname = plain;
  return NextResponse.redirect(url, 308);
}
const PUBLIC = /^\/(?:en|(?:en\/)?(?:treatments|offices)(?:\/[a-z0-9-]+)?|(?:en\/)?(?:prices|book|privacy)|before-after|read(?:\/[a-z0-9-]+)?|ask(?:\/[a-z0-9-]+)?|gift|clinic|me)$/;

export const config = { matcher: ["/((?!_next/|api/|my/|how/|visit/|sooner/|c/|g/|n/|r/|f/|with/|follow/|gift/|mcp|oauth|\\.well-known)[^.]*[A-Z][^.]*)"] };
