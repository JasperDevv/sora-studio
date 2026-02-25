import { NextResponse } from "next/server";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function fail(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    {
      error: message,
      details
    },
    { status }
  );
}

export async function parseJson<T>(request: Request): Promise<T> {
  return (await request.json()) as T;
}
