import { nearestPlace, searchPlaces } from "@/lib/places";
import { allPlaces } from "@/lib/places-server";

/**
 * Places matching what a visitor typed in the setup (?q=), or the known city nearest a located visitor (?lat=&lon=,
 * rounded to about half a mile by the browser). Looked up here so their location never goes to an outside service.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  if (params.has("lat") && params.has("lon")) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return Response.json([], { status: 400 });
    const near = nearestPlace(allPlaces(), lat, lon);
    return Response.json(near ? [near] : [], { headers: { "cache-control": "no-store" } });
  }
  const q = params.get("q") ?? "";
  return Response.json(searchPlaces(allPlaces(), q.slice(0, 80)), { headers: { "cache-control": "public, max-age=3600" } });
}
