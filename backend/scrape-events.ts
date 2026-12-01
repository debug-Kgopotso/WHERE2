import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { load } from "cheerio";

type ScrapedEvent = {
  title: string;
  description: string | null;
  category: string | null;
  venue: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  start_at: string;
  end_at: string | null;
  price_info: string | null;
  poster_url: string | null;
  external_ticket_url: string | null;
  has_live_tickets: boolean;
  source_url: string;
  source_name: string;
  source: "scraper";
  status: "approved";
};

type City = { name: string; slug: string; lat?: number; lng?: number; country?: string };
type JsonLd = Record<string, unknown> | JsonLd[];

const DEFAULT_CITIES: City[] = [
  { name: "Cape Town", slug: "cape-town", lat: -33.9249, lng: 18.4241, country: "South Africa" },
  { name: "Johannesburg", slug: "johannesburg", lat: -26.2041, lng: 28.0473, country: "South Africa" },
  { name: "Durban", slug: "durban", lat: -29.8587, lng: 31.0218, country: "South Africa" },
];
const KNOWN_CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  "cape town": { lat: -33.9249, lng: 18.4241 },
  johannesburg: { lat: -26.2041, lng: 28.0473 },
  joburg: { lat: -26.2041, lng: 28.0473 },
  durban: { lat: -29.8587, lng: 31.0218 },
  pretoria: { lat: -25.7479, lng: 28.2293 },
  stellenbosch: { lat: -33.9321, lng: 18.8602 },
  gqeberha: { lat: -33.9608, lng: 25.6022 },
  "port elizabeth": { lat: -33.9608, lng: 25.6022 },
  bloemfontein: { lat: -29.0852, lng: 26.1596 },
  umhlanga: { lat: -29.7277, lng: 31.0821 },
  knysna: { lat: -34.0356, lng: 23.0488 },
  soweto: { lat: -26.2485, lng: 27.854 },
  sandton: { lat: -26.1076, lng: 28.0567 },
  midrand: { lat: -25.9895, lng: 28.127 },
  fourways: { lat: -26.0167, lng: 28.0069 },
  randburg: { lat: -26.0936, lng: 27.9981 },
  rosebank: { lat: -26.146, lng: 28.0436 },
  "east london": { lat: -33.0153, lng: 27.9116 },
  polokwane: { lat: -23.9045, lng: 29.4688 },
  pietermaritzburg: { lat: -29.6006, lng: 30.3794 },
  george: { lat: -33.963, lng: 22.4617 },
  kimberley: { lat: -28.7282, lng: 24.7499 },
  nelspruit: { lat: -25.4753, lng: 30.9694 },
  mbombela: { lat: -25.4753, lng: 30.9694 },
  mthatha: { lat: -31.5889, lng: 28.7844 },
  rustenburg: { lat: -25.6676, lng: 27.2421 },
  potchefstroom: { lat: -26.7167, lng: 27.1 },
  witbank: { lat: -25.877, lng: 29.232 },
  emalahleni: { lat: -25.877, lng: 29.232 },
  paarl: { lat: -33.7342, lng: 18.9621 },
  worcester: { lat: -33.6465, lng: 19.4485 },
  hermanus: { lat: -34.4187, lng: 19.2345 },
  centurion: { lat: -25.8603, lng: 28.1894 },
  "mossel bay": { lat: -34.1831, lng: 22.146 },
  oudtshoorn: { lat: -33.5907, lng: 22.2014 },
  upington: { lat: -28.4478, lng: 21.2561 },
  mafikeng: { lat: -25.8652, lng: 25.6442 },
  mahikeng: { lat: -25.8652, lng: 25.6442 },
  durbanville: { lat: -33.8306, lng: 18.6481 },
  klerksdorp: { lat: -26.852, lng: 26.6667 },
  welkom: { lat: -27.9774, lng: 26.7351 },
  "richards bay": { lat: -28.7807, lng: 32.0383 },
  ladysmith: { lat: -28.5597, lng: 29.7808 },
  secunda: { lat: -26.5158, lng: 29.1914 },
  tzaneen: { lat: -23.8332, lng: 30.1635 },
  phalaborwa: { lat: -23.9427, lng: 31.1411 },
  harrismith: { lat: -28.2728, lng: 29.1294 },
  langebaan: { lat: -33.0975, lng: 18.0266 },
  "saldanha bay": { lat: -33.0117, lng: 17.9442 },
  ceres: { lat: -33.369, lng: 19.311 },
  vredenburg: { lat: -32.907, lng: 17.989 },
  darling: { lat: -33.378, lng: 18.377 },
  bredasdorp: { lat: -34.5322, lng: 20.0403 },
  gansbaai: { lat: -34.5805, lng: 19.3518 },
  grahamstown: { lat: -33.3106, lng: 26.5256 },
  makhanda: { lat: -33.3106, lng: 26.5256 },
  kroonstad: { lat: -27.6504, lng: 27.2349 },
  vanderbijlpark: { lat: -26.6992, lng: 27.8378 },
  boksburg: { lat: -26.212, lng: 28.262 },
  brakpan: { lat: -26.236, lng: 28.37 },
  "middelburg (mpumalanga)": { lat: -25.7751, lng: 29.4648 },
  vryheid: { lat: -27.7695, lng: 30.7916 },
  kathu: { lat: -27.695, lng: 23.049 },
  franschhoek: { lat: -33.9133, lng: 19.1197 },
  sedgefield: { lat: -34.018, lng: 22.798 },
  riversdale: { lat: -34.093, lng: 21.257 },
  citrusdal: { lat: -32.589, lng: 19.014 },
  "lamberts bay": { lat: -32.091, lng: 18.305 },
  "cape agulhas": { lat: -34.832, lng: 20.017 },
  ladismith: { lat: -33.493, lng: 21.267 },
  "buffels bay": { lat: -34.083, lng: 22.974 },
};
const MAX_EVENTS_PER_CITY = 50;
const TICKET_CHECK_CONCURRENCY = 5;
const INSERT_BATCH_SIZE = 40;
const MAX_GEOCODE_LOOKUPS = 3;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 4;

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function withKnownCoordinates(city: City): City {
  if (Number.isFinite(city.lat) && Number.isFinite(city.lng)) return city;
  const known = KNOWN_CITY_COORDINATES[city.name.trim().toLowerCase()];
  return known ? { ...city, ...known } : city;
}

function mapCategory(value: string | null) {
  const text = (value ?? "").toLowerCase();
  if (/music|gig|concert|dj|live band/.test(text)) return "Music";
  if (/food|drink|wine|supper|braai|dining/.test(text)) return "Food & Drink";
  if (/market/.test(text)) return "Markets";
  if (/art|theatre|theater|film|gallery|dance/.test(text)) return "Arts";
  if (/comedy|standup|stand-up/.test(text)) return "Comedy";
  if (/sport|run|race|marathon|fitness|cycling|athletics/.test(text)) return "Sports";
  if (/night|club|party/.test(text)) return "Nightlife";
  if (/family|kids|children/.test(text)) return "Family";
  if (/network|business|conference/.test(text)) return "Networking";
  return "Community";
}

function eventSlug(event: Pick<ScrapedEvent, "title" | "venue" | "start_at">) {
  const day = event.start_at.slice(0, 10);
  return slugify(`${event.title}-${event.venue}-${day}`).slice(0, 90);
}

function getCities(): City[] {
  const configured = process.env.SCRAPER_CITIES;
  if (!configured) return DEFAULT_CITIES;
  const cities = configured
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({
      name,
      slug: name
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
      country: process.env.SCRAPER_COUNTRY ?? "South Africa",
    }));
  if (cities.length === 0) throw new Error("SCRAPER_CITIES contains no valid cities");
  return cities;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asText(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return null;
}

function schemaEvents(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(schemaEvents);
  const record = asRecord(value);
  if (!record) return [];

  const graph = Array.isArray(record["@graph"]) ? schemaEvents(record["@graph"]) : [];
  const types = Array.isArray(record["@type"]) ? record["@type"] : [record["@type"]];
  const isEvent = types.some(
    (type) => typeof type === "string" && /event$/i.test(type),
  );
  return [...(isEvent ? [record] : []), ...graph];
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = load(value).text().replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 5_000) : null;
}

function formatPrice(offers: unknown): string | null {
  const list = Array.isArray(offers) ? offers : [offers];
  const prices = list
    .map(asRecord)
    .filter((offer): offer is Record<string, unknown> => offer !== null)
    .map((offer) => {
      const price = asText(offer.price);
      if (!price) return null;
      const currency = asText(offer.priceCurrency);
      if (Number(price) === 0) return "Free";
      if (!currency || currency.toUpperCase() === "ZAR") return `R${price}`;
      return `${currency.toUpperCase()} ${price}`;
    })
    .filter((price): price is string => price !== null);
  return [...new Set(prices)].join(" - ") || null;
}

function safeWebUrl(value: unknown, baseUrl: string): string | null {
  const text = asText(value);
  if (!text) return null;
  try {
    const url = new URL(text, baseUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function getAddress(location: unknown): { venue: string; address: string } {
  const place = asRecord(location);
  const addressValue = place?.address;
  const addressRecord = asRecord(addressValue);
  const addressParts = addressRecord
    ? [
        addressRecord.streetAddress,
        addressRecord.addressLocality,
        addressRecord.addressRegion,
        addressRecord.postalCode,
        addressRecord.addressCountry,
      ]
        .map(asText)
        .filter((part): part is string => part !== null)
    : [];
  return {
    venue: asText(place?.name) ?? "",
    address:
      (typeof addressValue === "string" ? addressValue.trim() : null) ??
      addressParts.join(", "),
  };
}

function getCoordinates(location: unknown, city: City) {
  const place = asRecord(location);
  const geo = asRecord(place?.geo);
  const lat = Number(geo?.latitude ?? geo?.lat ?? city.lat);
  const lng = Number(geo?.longitude ?? geo?.lng ?? city.lng);
  const validCoordinates =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;
  return {
    lat: validCoordinates ? lat : city.lat ?? 0,
    lng: validCoordinates ? lng : city.lng ?? 0,
  };
}

function getImage(value: unknown, baseUrl: string) {
  const image = Array.isArray(value) ? value[0] : value;
  if (typeof image === "string") return safeWebUrl(image, baseUrl);
  return safeWebUrl(asRecord(image)?.url, baseUrl);
}

function parsePage(html: string, pageUrl: string, city: City): ScrapedEvent[] {
  const $ = load(html);
  const events: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, script) => {
    const content = $(script).contents().text();
    try {
      events.push(...schemaEvents(JSON.parse(content) as JsonLd));
    } catch (error) {
      console.warn("Skipping malformed JSON-LD on event source page", {
        pageUrl,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });

  return events.flatMap((event) => {
    const title = asText(event.name);
    const start = asText(event.startDate);
    const startDate = start ? new Date(start) : null;
    const location = getAddress(event.location);
    const coordinates = getCoordinates(event.location, city);
    if (!title || !startDate || Number.isNaN(startDate.getTime()) || !location.venue) {
      return [];
    }
    const end = asText(event.endDate);
    const endDate = end ? new Date(end) : null;
    const offers = Array.isArray(event.offers) ? event.offers[0] : event.offers;
    const offer = asRecord(offers);
    const ticketUrl =
      safeWebUrl(offer?.url, pageUrl) ?? safeWebUrl(event.url, pageUrl);

    return [
      {
        title: title.slice(0, 500),
        description: cleanText(event.description),
        category: mapCategory(asText(event.eventType) ?? asText(event.category)),
        venue: location.venue.slice(0, 500),
        address: location.address.slice(0, 1_000),
        city: city.name,
        ...coordinates,
        start_at: startDate.toISOString(),
        end_at:
          endDate && !Number.isNaN(endDate.getTime()) ? endDate.toISOString() : null,
        price_info: formatPrice(event.offers),
        poster_url: getImage(event.image, pageUrl),
        external_ticket_url: ticketUrl,
        has_live_tickets: false,
        source_url: safeWebUrl(event.url, pageUrl) ?? pageUrl,
        source_name: new URL(pageUrl).hostname.replace(/^www\./, ""),
        source: "scraper" as const,
        status: "approved" as const,
      },
    ];
  });
}

async function geocodeCity(city: City): Promise<City> {
  const known = withKnownCoordinates(city);
  if (Number.isFinite(known.lat) && Number.isFinite(known.lng)) return known;
  const endpoint = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(city.name)}`;
  const response = await fetch(endpoint, {
    headers: {
      accept: "application/json",
      "user-agent": process.env.LOCATION_USER_AGENT ?? "WHERE2/1.0 (location search)",
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Could not locate ${city.name} (HTTP ${response.status})`);
  const results = (await response.json()) as Array<{ lat: string; lon: string }>;
  const lat = Number(results[0]?.lat);
  const lng = Number(results[0]?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(`Could not find coordinates for ${city.name}`);
  }
  return { ...city, lat, lng };
}

function blockedIp(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const octets = address.split(".").map(Number);
    const [a, b] = octets;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (version === 6) {
    const normalized = address.toLowerCase();
    if (normalized.startsWith("::ffff:")) {
      const mapped = normalized.slice(7);
      return isIP(mapped) === 4 ? blockedIp(mapped) : true;
    }
    return (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      /^fe[89ab]/.test(normalized) ||
      normalized.startsWith("ff")
    );
  }
  return true;
}

async function assertPublicUrl(url: URL) {
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password ||
    url.hostname === "localhost" ||
    url.hostname.endsWith(".localhost")
  ) {
    throw new Error("Ticket URL is not a valid public HTTP(S) URL");
  }
  const addresses = isIP(url.hostname)
    ? [{ address: url.hostname }]
    : await lookup(url.hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(({ address }) => blockedIp(address))) {
    throw new Error("Ticket URL resolves to a non-public IP address");
  }
}

async function checkTicketUrl(ticketUrl: string | null): Promise<boolean> {
  if (!ticketUrl) return false;
  let url = new URL(ticketUrl);

  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    await assertPublicUrl(url);
    let response = await fetch(url, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(6_000),
      headers: { "user-agent": process.env.SCRAPER_USER_AGENT ?? "WHERE2-EventScraper/1.0" },
    });

    if (response.status === 405 || response.status === 501) {
      response = await fetch(url, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(6_000),
        headers: {
          range: "bytes=0-0",
          "user-agent": process.env.SCRAPER_USER_AGENT ?? "WHERE2-EventScraper/1.0",
        },
      });
      await response.body?.cancel();
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirect === MAX_REDIRECTS) return false;
      url = new URL(location, url);
      continue;
    }
    return response.status === 200;
  }
  return false;
}

type TicketmasterEvent = {
  name?: string;
  url?: string;
  info?: string;
  pleaseNote?: string;
  dates?: { start?: { dateTime?: string }; end?: { dateTime?: string } };
  images?: { url?: string; width?: number }[];
  priceRanges?: { min?: number; max?: number; currency?: string }[];
  classifications?: { segment?: { name?: string }; genre?: { name?: string } }[];
  _embedded?: {
    venues?: {
      name?: string;
      city?: { name?: string };
      address?: { line1?: string };
      location?: { latitude?: string; longitude?: string };
    }[];
  };
};

function ticketmasterPrice(ranges: TicketmasterEvent["priceRanges"]) {
  const prices = (ranges ?? [])
    .map((range) => {
      if (typeof range.min !== "number") return null;
      if (range.min === 0) return "Free";
      const currency = range.currency?.toUpperCase();
      const max = typeof range.max === "number" && range.max !== range.min ? `–${range.max}` : "";
      if (!currency || currency === "ZAR") return `R${range.min}${max}`;
      return `${currency} ${range.min}${max}`;
    })
    .filter((price): price is string => price !== null);
  return [...new Set(prices)].join(" · ") || null;
}

async function fetchTicketmasterEvents(city: City): Promise<ScrapedEvent[]> {
  const apiKey = process.env.TICKETMASTER_API_KEY?.trim();
  if (!apiKey || !Number.isFinite(city.lat) || !Number.isFinite(city.lng)) return [];
  const params = new URLSearchParams({
    apikey: apiKey,
    countryCode: "ZA",
    latlong: `${city.lat},${city.lng}`,
    radius: "40",
    unit: "km",
    size: "50",
    sort: "date,asc",
  });
  const response = await fetch(`https://app.ticketmaster.com/discovery/v2/events.json?${params}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = (await response.json()) as { _embedded?: { events?: TicketmasterEvent[] } };
  const now = Date.now();
  return (body._embedded?.events ?? []).flatMap((event) => {
    const title = event.name?.trim();
    const start = event.dates?.start?.dateTime;
    const startDate = start ? new Date(start) : null;
    const venue = event._embedded?.venues?.[0];
    const venueName = venue?.name?.trim();
    if (!title || !startDate || Number.isNaN(startDate.getTime()) || startDate.getTime() < now || !venueName) {
      return [];
    }
    const end = event.dates?.end?.dateTime;
    const endDate = end ? new Date(end) : null;
    const lat = Number(venue?.location?.latitude ?? city.lat);
    const lng = Number(venue?.location?.longitude ?? city.lng);
    const image = [...(event.images ?? [])].sort((left, right) => (right.width ?? 0) - (left.width ?? 0))[0]?.url;
    const ticketUrl = safeWebUrl(event.url, "https://www.ticketmaster.co.za");
    const category = event.classifications?.[0]?.genre?.name ?? event.classifications?.[0]?.segment?.name ?? null;
    return [
      {
        title: title.slice(0, 500),
        description: cleanText(event.info ?? event.pleaseNote ?? null),
        category: mapCategory(category),
        venue: venueName.slice(0, 500),
        address: [venue?.address?.line1, venue?.city?.name, "South Africa"].filter(Boolean).join(", ").slice(0, 1_000),
        city: venue?.city?.name?.trim() || city.name,
        lat: Number.isFinite(lat) ? lat : city.lat ?? 0,
        lng: Number.isFinite(lng) ? lng : city.lng ?? 0,
        start_at: startDate.toISOString(),
        end_at: endDate && !Number.isNaN(endDate.getTime()) ? endDate.toISOString() : null,
        price_info: ticketmasterPrice(event.priceRanges),
        poster_url: safeWebUrl(image, "https://www.ticketmaster.co.za"),
        external_ticket_url: ticketUrl,
        has_live_tickets: false,
        source_url: ticketUrl ?? "https://www.ticketmaster.co.za",
        source_name: "ticketmaster.co.za",
        source: "scraper" as const,
        status: "approved" as const,
      },
    ];
  });
}

async function fetchCityEvents(city: City): Promise<ScrapedEvent[]> {
  const configuredSources = (process.env.SCRAPER_SOURCE_URLS ?? "")
    .split(";")
    .map((source) => source.trim())
    .filter(Boolean);
  const country = city.country?.trim() || process.env.SCRAPER_COUNTRY || "South Africa";
  const countrySlug = country
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const hub = nearestListedCity(city);
  const sourceUrls = [
    `https://www.eventbrite.com/d/${encodeURIComponent(countrySlug)}--${encodeURIComponent(city.slug)}/all-events/`,
    ...(hub
      ? [`https://www.eventbrite.com/d/${encodeURIComponent(countrySlug)}--${encodeURIComponent(hub.slug)}/all-events/`]
      : []),
    ...configuredSources.map((template) =>
      template
        .replaceAll("{city}", encodeURIComponent(city.name))
        .replaceAll("{citySlug}", encodeURIComponent(city.slug))
        .replaceAll("{country}", encodeURIComponent(country)),
    ),
  ];
  const events: ScrapedEvent[] = [];
  let successfulSources = 0;
  const sourceErrors: string[] = [];

  if (process.env.TICKETMASTER_API_KEY?.trim()) {
    try {
      events.push(...(await fetchTicketmasterEvents(city)));
      successfulSources += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sourceErrors.push(`app.ticketmaster.com: ${message}`);
      console.warn("Ticketmaster event fetch failed", { city: city.name, error: message });
    }
  }

  for (const pageUrl of sourceUrls) {
    const parsedUrl = new URL(pageUrl);
    if (parsedUrl.protocol !== "https:") {
      sourceErrors.push(`Configured source must use HTTPS: ${parsedUrl.hostname}`);
      continue;
    }
    try {
      const response = await fetch(pageUrl, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: {
          "user-agent": process.env.SCRAPER_USER_AGENT ?? "WHERE2-EventScraper/1.0",
          accept: "text/html",
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      successfulSources += 1;
      events.push(...parsePage(await response.text(), pageUrl, city));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sourceErrors.push(`${parsedUrl.hostname}: ${message}`);
      console.warn("Event source fetch failed", { source: parsedUrl.hostname, city: city.name, error: message });
    }
  }
  if (successfulSources === 0) {
    const onlyMissingPages = sourceErrors.length > 0 && sourceErrors.every((error) => error.includes("HTTP 404"));
    if (onlyMissingPages) {
      console.warn("No public event page exists for this place.", { city: city.name, errors: sourceErrors });
      return [];
    }
    throw new Error(sourceErrors.join("; ") || `No event sources responded for ${city.name}`);
  }
  return uniqueEvents(events).slice(0, MAX_EVENTS_PER_CITY);
}

function nearestListedCity(city: City): City | null {
  if (!Number.isFinite(city.lat) || !Number.isFinite(city.lng)) return null;
  let best: { name: string; lat: number; lng: number; distance: number } | null = null;
  for (const [name, coords] of Object.entries(KNOWN_CITY_COORDINATES)) {
    const distance = (coords.lat - (city.lat ?? 0)) ** 2 + (coords.lng - (city.lng ?? 0)) ** 2;
    if (!best || distance < best.distance) best = { name, lat: coords.lat, lng: coords.lng, distance };
  }
  if (!best || best.distance > 0.8 || slugify(best.name) === city.slug) return null;
  return {
    name: best.name.replace(/\b\w/g, (letter) => letter.toUpperCase()),
    slug: slugify(best.name),
    lat: best.lat,
    lng: best.lng,
    country: city.country,
  };
}

const NATIONAL_EVENT_PAGES = ["https://runningcalendar.co.za/races/country/za"];

async function fetchNationalEvents(cities: City[]): Promise<ScrapedEvent[]> {
  const fallback = cities[0];
  if (!fallback) return [];
  const events: ScrapedEvent[] = [];
  for (const pageUrl of NATIONAL_EVENT_PAGES) {
    try {
      const response = await fetch(pageUrl, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: {
          "user-agent": process.env.SCRAPER_USER_AGENT ?? "WHERE2-EventScraper/1.0",
          accept: "text/html",
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = parsePage(await response.text(), pageUrl, fallback);
      events.push(
        ...parsed.flatMap((event) => {
          const haystack = `${event.address} ${event.venue}`.toLowerCase();
          const match = cities.find((city) => haystack.includes(city.name.toLowerCase()));
          if (!match || typeof match.lat !== "number" || typeof match.lng !== "number") return [];
          return [{ ...event, city: match.name, lat: match.lat, lng: match.lng }];
        }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn("National event source fetch failed", { source: pageUrl, error: message });
    }
  }
  return events;
}

async function resolveCities(configured: City[]) {
  const cities: City[] = [];
  const skipped: { city: string; error: string }[] = [];
  let lookups = 0;
  for (const city of configured) {
    const known = withKnownCoordinates(city);
    if (Number.isFinite(known.lat) && Number.isFinite(known.lng)) {
      cities.push(known);
      continue;
    }
    if (lookups >= MAX_GEOCODE_LOOKUPS) {
      skipped.push({ city: city.name, error: "No saved coordinates, and the geocoding limit for this run was reached." });
      continue;
    }
    lookups += 1;
    if (lookups > 1) await new Promise((resolve) => setTimeout(resolve, 1_100));
    try {
      cities.push(await geocodeCity(known));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("Could not locate scraper city", { city: city.name, error: message });
      skipped.push({ city: city.name, error: message });
    }
  }
  return { cities, skipped };
}

async function loadPopularCities(supabase: {
  from: (table: string) => {
    select: (columns: string) => {
      limit: (count: number) => PromiseLike<{
        data: { default_location?: string | null }[] | null;
        error: { message: string } | null;
      }>;
    };
  };
}): Promise<City[]> {
  const { data, error } = await supabase.from("users").select("default_location").limit(200);
  if (error) {
    console.warn("Could not read popular account locations.", error.message);
    return [];
  }
  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const name = typeof row.default_location === "string" ? row.default_location.trim() : "";
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([name]) => withKnownCoordinates({
      name,
      slug: slugify(name),
      country: process.env.SCRAPER_COUNTRY ?? "South Africa",
    }))
    .filter((city) => Number.isFinite(city.lat) && Number.isFinite(city.lng));
}

function uniqueEvents(events: ScrapedEvent[]) {
  const seen = new Set<string>();
  return events.filter((event) => {
    const key = JSON.stringify([event.title, event.venue, event.start_at]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function checkTicketsWithLimit(events: ScrapedEvent[]) {
  const checked: ScrapedEvent[] = [];
  for (let index = 0; index < events.length; index += TICKET_CHECK_CONCURRENCY) {
    const batch = events.slice(index, index + TICKET_CHECK_CONCURRENCY);
    checked.push(
      ...(await Promise.all(
        batch.map(async (event) => {
          try {
            return {
              ...event,
              has_live_tickets: await checkTicketUrl(event.external_ticket_url),
            };
          } catch (error) {
            console.warn("Could not verify event ticket URL", {
              url: event.external_ticket_url,
              error: error instanceof Error ? error.message : String(error),
            });
            return { ...event, has_live_tickets: false };
          }
        }),
      )),
    );
  }
  return checked;
}

export async function runEventScraper(
  locationOverride?: { name: string; lat: number; lng: number; country?: string },
) {
  const supabase = createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  let cities: City[];
  if (locationOverride) {
    const { name, lat, lng } = locationOverride;
    if (
      !name.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      throw new Error("A valid location name and coordinates are required");
    }
    cities = [{
      name: name.trim().slice(0, 120),
      slug: name
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
      lat,
      lng,
      country: locationOverride.country,
    }];
  } else {
    const popular = await loadPopularCities(supabase);
    const configured = [...getCities(), ...popular];
    const seen = new Set<string>();
    const uniqueConfigured = configured.filter((city) => {
      const key = city.name.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const limit = Number(process.env.SCRAPER_CITY_LIMIT ?? "6");
    const cityLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 12) : 6;
    const resolved = await resolveCities(uniqueConfigured.slice(0, cityLimit));
    cities = resolved.cities;
    if (resolved.skipped.length > 0) {
      console.warn("Skipped scraper cities", resolved.skipped);
    }
    if (cities.length === 0) {
      throw new Error("No scraper cities could be located.");
    }
  }
  const cityResults = await Promise.all(
    cities.map(async (city) => {
      try {
        const events = await fetchCityEvents(city);
        console.info("Scraped event source city", { city: city.name, found: events.length });
        return { city: city.name, events, error: null };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("Event source scrape failed", { city: city.name, error: message });
        return { city: city.name, events: [], error: message };
      }
    }),
  );

  const nationalEvents = locationOverride ? [] : await fetchNationalEvents(cities);
  const parsedEvents = uniqueEvents([
    ...cityResults.flatMap((result) => result.events),
    ...nationalEvents,
  ]);
  const contentReuseAllowed = process.env.SCRAPER_IMPORT_SOURCE_CONTENT === "true";
  const checkedEvents = await checkTicketsWithLimit(parsedEvents);
  const rows = checkedEvents.map((event) => ({
    ...event,
    slug: eventSlug(event),
    category: mapCategory(event.category),
    description: contentReuseAllowed ? event.description : null,
    poster_url: contentReuseAllowed ? event.poster_url : null,
  }));

  let inserted = 0;
  const insertErrors: string[] = [];
  for (let index = 0; index < rows.length; index += INSERT_BATCH_SIZE) {
    const batch = rows.slice(index, index + INSERT_BATCH_SIZE);
    const { data, error } = await supabase
      .from("events")
      .upsert(batch, {
        onConflict: "title,venue,start_at",
        ignoreDuplicates: true,
      })
      .select("id");
    if (error) {
      console.error("Supabase event insert batch failed", { error: error.message });
      insertErrors.push(error.message);
      continue;
    }
    inserted += data?.length ?? 0;
  }
  if (rows.length > 0 && inserted === 0 && insertErrors.length > 0) {
    throw new Error(`Supabase event insert failed: ${insertErrors[0]}`);
  }

  if (rows.length > 0) {
    return {
      cities: cityResults.map(({ city, events, error: scrapeError }) => ({
        city,
        found: events.length,
        error: scrapeError,
      })),
      parsed: rows.length,
      inserted,
      insertErrors,
      failedCities: cityResults.filter((result) => result.error).length,
    };
  }

  return {
    cities: cityResults.map(({ city, events, error }) => ({
      city,
      found: events.length,
      error,
    })),
    parsed: 0,
    inserted: 0,
    failedCities: cityResults.filter((result) => result.error).length,
  };
}
