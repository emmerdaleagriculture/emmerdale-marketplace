import { NextResponse } from 'next/server';
import { siteUrl } from '@/lib/site';

/**
 * GET /go/membership forwards to the membership page. It is the upgrade link
 * in emails to people who use the app (contractor_app_welcome).
 *
 * It sits outside /account on purpose, like /go/pro/<id>: the Android app
 * claims /account*, and the membership page sells through Stripe, which the
 * app may not do (in the app it redirects to /app/earnings). A link from the
 * mail app to here opens in the browser, where they can pay.
 */
export function GET() {
  return NextResponse.redirect(`${siteUrl()}/account/membership`, 302);
}

export function HEAD() {
  return NextResponse.redirect(`${siteUrl()}/account/membership`, 302);
}
