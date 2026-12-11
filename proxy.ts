// A roster POSTed straight to the app's address (/ or /app) is handled by the upload API,
// so a script that sends the Excel file to the submitted link gets a JSON result.
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (request.method === "POST") {
    return NextResponse.rewrite(new URL(`/api/campaigns${request.nextUrl.search}`, request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/", "/app"] };
