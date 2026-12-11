import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  const country = request.headers.get('x-vercel-ip-country') || '';
  const region = request.headers.get('x-vercel-ip-country-region') || '';
  const rawCity = request.headers.get('x-vercel-ip-city') || '';
  let city = rawCity;
  try { city = decodeURIComponent(rawCity); } catch {}
  return NextResponse.json({
    country_code: /^[A-Z]{2}$/.test(country) ? country : '',
    region: region.slice(0, 100),
    city: city.slice(0, 150),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
