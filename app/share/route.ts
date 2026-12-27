import { NextResponse } from 'next/server';
// The service worker normally catches a shared PDF. This is only reached if it is not running yet.
export const POST = (req: Request) => NextResponse.redirect(new URL('/?shared=again', req.url), 303);
export const GET = (req: Request) => NextResponse.redirect(new URL('/', req.url), 303);
