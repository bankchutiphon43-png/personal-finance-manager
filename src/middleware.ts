import { NextResponse, type NextRequest } from "next/server";

export function middleware(_request: NextRequest) {
  // Authentication and per-user data isolation are enforced by Firebase Auth
  // and Cloud Firestore Security Rules (firestore.rules).
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
