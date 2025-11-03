import React, { useMemo, useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Search, MapPin, Calendar, Truck, Phone, Mail, Ruler, Info, BadgeCheck, Printer, FileDown, Filter } from "lucide-react";
import { format } from "date-fns";

// --- shadcn/ui imports ---
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

// ========= Types =========
export type Dimension = {
  width_ft: number;
  height_ft: number;
  length_ft: number;
  weight_lbs: number;
};

export type Contact = {
  name: string;
  phone?: string;
  email?: string;
  company?: string;
  role?: "Pilot Car" | "Police Escort" | "Shipper" | "Consignee" | "Dispatcher" | "Other";
  notes?: string;
};

export type Stop = {
  kind: "Pickup" | "Delivery" | "Stop";
  name: string; // Facility name
  address: string; // Full address
  contact?: Contact;
  dateISO: string; // planned date/time in ISO
  window?: { startISO: string; endISO: string };
  instructions?: string;
};

export type PermitRef = {
  state: string; // e.g., "TX"
  number?: string; // e.g., "JXF 3965243"
  escort_required?: boolean;
  police_required?: boolean;
  notes?: string;
};

export type Trip = {
  id: string; // internal load id or ref
  customer: string; // e.g., Google
  unit: string; // tractor/trailer id or driver name
  status: "Planned" | "Assigned" | "En Route" | "Staged" | "Loaded" | "Delivered" | "On Hold";
  route_overview?: string; // human summary
  map_waypoints?: string[]; // optional waypoint addresses
  dims: Dimension;
  stops: Stop[]; // at least one pickup and one delivery preferred
  pilot_team?: Contact[]; // pilot car(s) + escorts
  permits?: PermitRef[];
  notes?: string;
  future?: boolean; // mark as future trip (dispatcher toggle)
  attachments?: { name: string; url?: string }[]; // POD, BOL, pics, etc.
};

// ========= Sample Data (demo) =========
const SAMPLE_TRIPS: Trip[] = [
  {
    id: "DEM-1027",
    customer: "Google",
    unit: "John Rich – Truck 218",
    status: "Staged",
    route_overview: "TX → AR → TN → VA (16' wide – police likely in VA/TN metros)",
    map_waypoints: ["7000 TPC Pkwy, San Antonio, TX", "Little Rock, AR", "Nashville, TN", "Ashburn, VA"],
    dims: { width_ft: 16, height_ft: 14.2, length_ft: 85, weight_lbs: 148000 },
    stops: [
      {
        kind: "Pickup",
        name: "Shipper – Lone Star Yard",
        address: "7000 TPC Pkwy, San Antonio, TX 78259",
        contact: { name: "Maria Lopez", phone: "210-555-1877", role: "Shipper" },
        dateISO: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        window: {
          startISO: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          endISO: new Date(Date.now() + 26 * 3600 * 1000).toISOString(),
        },
        instructions: "Check in at Gate B. Bring hard hat and safety vest.",
      },
      {
        kind: "Delivery",
        name: "Consignee – Google DC Ashburn",
        address: "22280 Pacific Blvd, Sterling, VA 20166",
        contact: { name: "Dock – Bldg 3", phone: "571-555-9922", role: "Consignee" },
        dateISO: new Date(Date.now() + 4 * 24 * 3600 * 1000).toISOString(),
        instructions: "Deliver to pad C. Call 30 min prior.",
      },
    ],
    pilot_team: [
      { name: "Nico", phone: "973-555-2111", company: "Hudson Pilot", role: "Pilot Car", notes: "Lead – East of Nashville" },
      { name: "Elliot", phone: "615-555-7441", company: "Volunteer Escorts", role: "Police Escort", notes: "TN metro if required" },
    ],
    permits: [
      { state: "TX", number: "TX-845193", escort_required: false, police_required: false },
      { state: "AR", number: "AR-99203", escort_required: true },
      { state: "TN", number: "TN-44122", escort_required: true, police_required: true, notes: "Nashville metro" },
      { state: "VA", number: "VA-77410", escort_required: true, police_required: true },
    ],
    notes: "Empty permits needed for reposition from Dallas yard.",
    attachments: [
      { name: "BOL.pdf" },
      { name: "Route Pics.zip" },
    ],
  },
  {
    id: "DEM-1034",
    customer: "Meta",
    unit: "Paul Taylor – Truck 104",
    status: "Assigned",
    route_overview: "NC → GA staging for 9/17 AM",
    dims: { width_ft: 12, height_ft: 13.6, length_ft: 70, weight_lbs: 98000 },
    stops: [
      { kind: "Pickup", name: "Greensboro Yard", address: "3900 N Elm St, Greensboro, NC 27455", dateISO: new Date(Date.now()).toISOString() },
      { kind: "Delivery", name: "Palmetto Staging", address: "5300 Roosevelt Hwy, Atlanta, GA 30349", dateISO: new Date(Date.now() + 24 * 3600 * 1000).toISOString() },
    ],
    pilot_team: [{ name: "Albrix", phone: "404-555-8344", company: "Peach State Pilots", role: "Pilot Car" }],
    permits: [{ state: "GA", number: "JXF 3965243", escort_required: false }],
    future: true,
  },
];

// ========= Utilities =========
function earliestStopTime(trip: Trip): number | null {
  if (!trip?.stops?.length) return null;
  const times = trip.stops
    .map((s) => new Date(s.dateISO).getTime())
    .filter((n) => Number.isFinite(n));
  if (!times.length) return null;
  return Math.min(...times);
}

// A trip is considered "Future" only if the checkbox is set AND the earliest stop is still ahead of "now".
function isFutureTrip(trip: Trip, nowMs: number): boolean {
  if (!trip?.future) return false;
  const first = earliestStopTime(trip);
  if (first == null) return true; // no dates yet → keep in Future until there is a valid date
  return first > nowMs; // flips to Active once the earliest stop time arrives
}

function gmapsDirectionsLink(stops: Stop[], waypoints?: string[]) {
  if (!stops.length) return "https://maps.google.com";
  const origin = encodeURIComponent(stops[0].address);
  const destination = encodeURIComponent(stops[stops.length - 1].address);
  const wp = (waypoints || []).map(encodeURIComponent).join("|");
  const base = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}`;
  return wp ? `${base}&waypoints=${wp}` : base;
}

function inRouteLinkFromStops(stops: Stop[]) {
  if (!stops?.length) return "inroute://";
  const params = stops.map((s) => `loc=${encodeURIComponent(s.address)}`).join("&");
  return `inroute://searches?${params}`;
}

function lbs(n: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n) + " lb";
}

function feet(n: number) {
  return `${n}`.includes(".") ? `${n.toFixed(1)} ft` : `${n} ft`;
}

// ========= Main Component =========
export default function DriverTripApp() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string>("All");
  const [trips, setTrips] = useState<Trip[]>(SAMPLE_TRIPS);
  const [showEditor, setShowEditor] = useState(false);
  const emptyTrip = (): Trip => ({
    id: "",
    customer: "",
    unit: "",
    status: "Planned",
    route_overview: "",
    map_waypoints: [],
    dims: { width_ft: 0, height_ft: 0, length_ft: 0, weight_lbs: 0 },
    stops: [],
    pilot_team: [],
    permits: [],
    notes: "",
    future: false,
    attachments: [],
  });
  const [draft, setDraft] = useState<Trip>(emptyTrip());
  const [selected, setSelected] = useState<Trip | null>(SAMPLE_TRIPS[0]);

  // Tick the clock every minute so Future→Active rollover happens without reload
  const [now, setNow] = useState<number>(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    return trips.filter((t) => {
      const q = query.toLowerCase();
      const text = [t.id, t.customer, t.unit, t.route_overview, t.notes]
        .concat(t.stops.map((s) => `${s.name} ${s.address} ${s.instructions ?? ""}`))
        .join(" ")
        .toLowerCase();
      const matchesQuery = !q || text.includes(q);
      const matchesStatus = status === "All" || t.status === status;
      return matchesQuery && matchesStatus;
    });
  }, [query, status, trips]);

  function printSelected() {
    const printable = document.getElementById("printable");
    if (!printable) return;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>${selected?.id} – Itinerary</title><style>body{font-family:Inter,system-ui,Arial;padding:24px} h1{margin:0 0 8px} .row{display:flex;gap:16px;flex-wrap:wrap} .card{border:1px solid #e5e7eb;border-radius:16px;padding:16px;margin:12px 0} .muted{color:#6b7280} table{width:100%;border-collapse:collapse} td,th{border-bottom:1px solid #e5e7eb;padding:8px;text-align:left}</style></head><body>`);
    w.document.write(printable.innerHTML);
    w.document.write("</body></html>");
    w.document.close();
    w.focus();
    w.print();
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(selected, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selected?.id ?? "trip"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT: List / Filters */}
        <Card className="lg:col-span-1 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-xl">Trips</CardTitle>
            <Badge variant="secondary" className="rounded-2xl">{filtered.length} shown</Badge>
          </CardHeader>
          <CardContent>
            {/* Manual entry editor */}
            <div className="mb-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-medium">Manual data entry</div>
                <Button variant={showEditor ? "secondary" : "default"} size="sm" onClick={() => setShowEditor(!showEditor)}>
                  {showEditor ? "Hide" : "Add Trip"}
                </Button>
              </div>
              {showEditor && (
                <div className="mt-3 p-3 border rounded-2xl space-y-3">
                  <div className="grid md:grid-cols-3 gap-3">
                    <div className="flex items-center space-x-2 mt-1">
                      <input type="checkbox" checked={draft.future || false} onChange={(e) => setDraft({ ...draft, future: e.target.checked })} />
                      <Label>Future trip</Label>
                    </div>
                    <div>
                      <Label>Load ID</Label>
                      <Input value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} placeholder="DEM-2001" />
                    </div>
                    <div>
                      <Label>Customer</Label>
                      <Input value={draft.customer} onChange={(e) => setDraft({ ...draft, customer: e.target.value })} placeholder="Google" />
                    </div>
                    <div>
                      <Label>Unit / Driver</Label>
                      <Input value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} placeholder="John Rich – Truck 218" />
                    </div>
                    <div>
                      <Label>Status</Label>
                      <Select value={draft.status} onValueChange={(v) => setDraft({ ...draft, status: v as Trip["status"] })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {["Planned", "Assigned", "En Route", "Staged", "Loaded", "Delivered", "On Hold"].map((s) => (
                            <SelectItem key={s} value={s}>{s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="md:col-span-2">
                      <Label>Route overview</Label>
                      <Input value={draft.route_overview || ""} onChange={(e) => setDraft({ ...draft, route_overview: e.target.value })} placeholder="TX → AR → TN → VA" />
                    </div>
                  </div>

                  <div className="grid md:grid-cols-4 gap-3">
                    <div>
                      <Label>Width (ft)</Label>
                      <Input type="number" value={draft.dims.width_ft} onChange={(e) => setDraft({ ...draft, dims: { ...draft.dims, width_ft: parseFloat(e.target.value) || 0 } })} />
                    </div>
                    <div>
                      <Label>Height (ft)</Label>
                      <Input type="number" value={draft.dims.height_ft} onChange={(e) => setDraft({ ...draft, dims: { ...draft.dims, height_ft: parseFloat(e.target.value) || 0 } })} />
                    </div>
                    <div>
                      <Label>Length (ft)</Label>
                      <Input type="number" value={draft.dims.length_ft} onChange={(e) => setDraft({ ...draft, dims: { ...draft.dims, length_ft: parseFloat(e.target.value) || 0 } })} />
                    </div>
                    <div>
                      <Label>Weight (lbs)</Label>
                      <Input type="number" value={draft.dims.weight_lbs} onChange={(e) => setDraft({ ...draft, dims: { ...draft.dims, weight_lbs: parseFloat(e.target.value) || 0 } })} />
                    </div>
                  </div>

                  {/* Stops */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="font-medium text-sm">Stops</div>
                      <Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, stops: [...draft.stops, { kind: draft.stops.length ? "Stop" : "Pickup", name: "", address: "", dateISO: new Date().toISOString() }] })}>Add Stop</Button>
                    </div>
                    {draft.stops.map((s, i) => (
                      <div key={i} className="grid md:grid-cols-5 gap-2 p-2 border rounded-xl">
                        <div>
                          <Label>Type</Label>
                          <Select value={s.kind} onValueChange={(v) => {
                            const arr = [...draft.stops];
                            arr[i] = { ...s, kind: v as Stop["kind"] };
                            setDraft({ ...draft, stops: arr });
                          }}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {["Pickup", "Delivery", "Stop"].map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label>Name</Label>
                          <Input value={s.name} onChange={(e) => { const arr = [...draft.stops]; arr[i] = { ...s, name: e.target.value }; setDraft({ ...draft, stops: arr }); }} placeholder="Facility name" />
                        </div>
                        <div className="md:col-span-2">
                          <Label>Address</Label>
                          <Input value={s.address} onChange={(e) => { const arr = [...draft.stops]; arr[i] = { ...s, address: e.target.value }; setDraft({ ...draft, stops: arr }); }} placeholder="Full street, city, state, zip" />
                        </div>
                        <div>
                          <Label>Date & time</Label>
                          <Input type="datetime-local" onChange={(e) => { const arr = [...draft.stops]; arr[i] = { ...s, dateISO: new Date(e.target.value).toISOString() }; setDraft({ ...draft, stops: arr }); }} />
                        </div>
                        <div className="md:col-span-5">
                          <Label>Instructions</Label>
                          <Textarea value={s.instructions || ""} onChange={(e) => { const arr = [...draft.stops]; arr[i] = { ...s, instructions: e.target.value }; setDraft({ ...draft, stops: arr }); }} placeholder="Gate, PPE, dock notes, call-ahead, etc." />
                        </div>
                        <div className="md:col-span-5 text-right">
                          <Button size="sm" variant="ghost" onClick={() => { const arr = [...draft.stops]; arr.splice(i, 1); setDraft({ ...draft, stops: arr }); }}>Remove</Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Pilot / Escorts */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between"><div className="font-medium text-sm">Pilot / Escorts</div><Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, pilot_team: [ ...(draft.pilot_team || []), { name: "", phone: "", role: "Pilot Car" } ] })}>Add Pilot/Escort</Button></div>
                    {(draft.pilot_team || []).map((p, i) => (
                      <div key={i} className="grid md:grid-cols-4 gap-2 p-2 border rounded-xl">
                        <div>
                          <Label>Name</Label>
                          <Input value={p.name} onChange={(e) => { const arr = [ ...(draft.pilot_team || []) ]; arr[i] = { ...p, name: e.target.value }; setDraft({ ...draft, pilot_team: arr }); }} />
                        </div>
                        <div>
                          <Label>Phone</Label>
                          <Input value={p.phone || ""} onChange={(e) => { const arr = [ ...(draft.pilot_team || []) ]; arr[i] = { ...p, phone: e.target.value }; setDraft({ ...draft, pilot_team: arr }); }} />
                        </div>
                        <div>
                          <Label>Role</Label>
                          <Select value={p.role || "Pilot Car"} onValueChange={(v) => { const arr = [ ...(draft.pilot_team || []) ]; arr[i] = { ...p, role: v as Contact["role"] }; setDraft({ ...draft, pilot_team: arr }); }}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {["Pilot Car", "Police Escort", "Shipper", "Consignee", "Dispatcher", "Other"].map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="md:col-span-1">
                          <Label>Company</Label>
                          <Input value={p.company || ""} onChange={(e) => { const arr = [ ...(draft.pilot_team || []) ]; arr[i] = { ...p, company: e.target.value }; setDraft({ ...draft, pilot_team: arr }); }} />
                        </div>
                        <div className="md:col-span-4">
                          <Label>Notes</Label>
                          <Textarea value={p.notes || ""} onChange={(e) => { const arr = [ ...(draft.pilot_team || []) ]; arr[i] = { ...p, notes: e.target.value }; setDraft({ ...draft, pilot_team: arr }); }} />
                        </div>
                        <div className="md:col-span-4 text-right">
                          <Button size="sm" variant="ghost" onClick={() => { const arr = [ ...(draft.pilot_team || []) ]; arr.splice(i, 1); setDraft({ ...draft, pilot_team: arr }); }}>Remove</Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Permits */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between"><div className="font-medium text-sm">Permits</div><Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, permits: [ ...(draft.permits || []), { state: "", number: "", escort_required: false, police_required: false } ] })}>Add Permit</Button></div>
                    {(draft.permits || []).map((p, i) => (
                      <div key={i} className="grid md:grid-cols-5 gap-2 p-2 border rounded-xl">
                        <div>
                          <Label>State</Label>
                          <Input value={p.state} onChange={(e) => { const arr = [ ...(draft.permits || []) ]; arr[i] = { ...p, state: e.target.value.toUpperCase() }; setDraft({ ...draft, permits: arr }); }} placeholder="TX" />
                        </div>
                        <div>
                          <Label>Permit #</Label>
                          <Input value={p.number || ""} onChange={(e) => { const arr = [ ...(draft.permits || []) ]; arr[i] = { ...p, number: e.target.value }; setDraft({ ...draft, permits: arr }); }} />
                        </div>
                        <div>
                          <Label>Escort</Label>
                          <Select value={p.escort_required ? "Yes" : "No"} onValueChange={(v) => { const arr = [ ...(draft.permits || []) ]; arr[i] = { ...p, escort_required: v === "Yes" }; setDraft({ ...draft, permits: arr }); }}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Yes">Yes</SelectItem>
                              <SelectItem value="No">No</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label>Police</Label>
                          <Select value={p.police_required ? "Yes" : "No"} onValueChange={(v) => { const arr = [ ...(draft.permits || []) ]; arr[i] = { ...p, police_required: v === "Yes" }; setDraft({ ...draft, permits: arr }); }}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Yes">Yes</SelectItem>
                              <SelectItem value="No">No</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label>Notes</Label>
                          <Input value={p.notes || ""} onChange={(e) => { const arr = [ ...(draft.permits || []) ]; arr[i] = { ...p, notes: e.target.value }; setDraft({ ...draft, permits: arr }); }} />
                        </div>
                        <div className="md:col-span-5 text-right">
                          <Button size="sm" variant="ghost" onClick={() => { const arr = [ ...(draft.permits || []) ]; arr.splice(i, 1); setDraft({ ...draft, permits: arr }); }}>Remove</Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div>
                    <Label>Notes</Label>
                    <Textarea value={draft.notes || ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
                  </div>

                  <div className="flex items-center justify-between">
                    <Button variant="outline" onClick={() => { setDraft(emptyTrip()); setShowEditor(false); }}>Cancel</Button>
                    <Button onClick={() => {
                      if (!draft.id || draft.stops.length < 1) { alert("Need at least Load ID and one Stop (address)."); return; }
                      const next = [...trips, draft];
                      setTrips(next);
                      setSelected(draft);
                      setDraft(emptyTrip());
                      setShowEditor(false);
                    }}>Save Trip</Button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2 mb-3">
              <div className="relative flex-1">
                <Search className="absolute left-2 top-2.5 h-4 w-4" />
                <Input placeholder="Search by load, customer, address…" className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <Filter className="h-4 w-4 mt-3 text-gray-500" />
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  {[
                    "All",
                    "Planned",
                    "Assigned",
                    "En Route",
                    "Staged",
                    "Loaded",
                    "Delivered",
                    "On Hold",
                  ].map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3">
              {/* Group trips by driver */}
              {Object.entries(
                filtered.reduce((acc: Record<string, Trip[]>, t) => {
                  const key = t.unit || "Unknown Driver";
                  acc[key] = acc[key] || [];
                  acc[key].push(t);
                  return acc;
                }, {})
              ).map(([driver, tripsForDriver]) => (
                <div key={driver} className="mb-4">
                  <div className="font-semibold text-gray-700 mb-2">{driver}</div>
                  <div className="space-y-2 ml-2">
                    <div className="text-xs text-gray-500">Active</div>
                    {tripsForDriver.filter((t) => !isFutureTrip(t, now)).map((t) => (
                      <motion.div key={t.id} layout>
                        <button
                          onClick={() => setSelected(t)}
                          className={`w-full text-left rounded-2xl p-3 border ${
                            selected?.id === t.id ? "border-blue-500 bg-blue-50" : "border-gray-200 bg-white hover:bg-gray-50"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="font-medium">{t.id} – {t.customer}</div>
                            <Badge className="rounded-2xl" variant={selected?.id === t.id ? "default" : "secondary"}>{t.status}</Badge>
                          </div>
                          <div className="mt-1 text-sm text-gray-600 flex items-center gap-2"><Truck className="h-4 w-4" /> {t.unit}</div>
                          <div className="mt-1 text-sm text-gray-600 flex items-center gap-2"><MapPin className="h-4 w-4" /> {t.route_overview ?? `${t.stops[0]?.address} → ${t.stops[t.stops.length - 1]?.address}`}</div>
                        </button>
                      </motion.div>
                    ))}

                    {tripsForDriver.some((t) => isFutureTrip(t, now)) && (
                      <>
                        <div className="text-xs text-gray-500 mt-3">Future</div>
                        {tripsForDriver.filter((t) => isFutureTrip(t, now)).map((t) => (
                          <motion.div key={t.id} layout>
                            <button
                              onClick={() => setSelected(t)}
                              className={`w-full text-left rounded-2xl p-3 border ${
                                selected?.id === t.id ? "border-blue-500 bg-blue-50" : "border-gray-200 bg-white hover:bg-gray-50"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <div className="font-medium">{t.id} – {t.customer}</div>
                                <Badge className="rounded-2xl" variant="secondary">Future</Badge>
                              </div>
                              <div className="mt-1 text-sm text-gray-600 flex items-center gap-2"><Truck className="h-4 w-4" /> {t.unit}</div>
                              <div className="mt-1 text-sm text-gray-600 flex items-center gap-2"><MapPin className="h-4 w-4" /> {t.route_overview ?? `${t.stops[0]?.address} → ${t.stops[t.stops.length - 1]?.address}`}</div>
                            </button>
                          </motion.div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* RIGHT: Details */}
        <Card className="lg:col-span-2 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-xl">{selected?.id} – {selected?.customer}</CardTitle>
              <div className="text-sm text-gray-600">{selected?.unit}</div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={exportJSON}><FileDown className="h-4 w-4 mr-2" /> Export</Button>
              <Button onClick={printSelected}><Printer className="h-4 w-4 mr-2" /> Print Itinerary</Button>
            </div>
          </CardHeader>
          <CardContent>
            {selected && (
              <div className="space-y-6" id="printable">
                {/* Header / Badges */}
                <div className="flex flex-wrap gap-2">
                  <Badge className="rounded-2xl" variant="default">{selected.status}</Badge>
                  <Badge className="rounded-2xl" variant="secondary">
                    <Ruler className="h-3.5 w-3.5 mr-1" /> {feet(selected.dims.width_ft)} W × {feet(selected.dims.height_ft)} H × {feet(selected.dims.length_ft)} L – {lbs(selected.dims.weight_lbs)}
                  </Badge>
                  {isFutureTrip(selected, now) && (
                    <Badge className="rounded-2xl" variant="outline">Future</Badge>
                  )}
                </div>

                {/* Route & Map */}
                <Card className="shadow-none border border-gray-200 rounded-2xl">
                  <CardHeader className="pb-2"><CardTitle className="text-lg flex items-center gap-2"><MapPin className="h-5 w-5" /> Route</CardTitle></CardHeader>
                  <CardContent className="pt-0">
                    <p className="text-sm text-gray-700 mb-2">{selected.route_overview || "Planned route"}</p>
                    <a className="inline-flex items-center gap-2 text-blue-600 underline" href={gmapsDirectionsLink(selected.stops, selected.map_waypoints)} target="_blank" rel="noreferrer">
                      Open in Google Maps
                    </a>
                    <a className="inline-flex items-center gap-2 text-blue-600 underline ml-4" href={inRouteLinkFromStops(selected.stops)}>
                      Open in inRoute (iOS)
                    </a>
                    <div className="grid md:grid-cols-2 gap-3 mt-3">
                      {selected.stops.map((s, i) => (
                        <div key={i} className="border rounded-2xl p-3">
                          <div className="flex items-center gap-2 text-sm text-gray-600"><Badge variant="secondary" className="rounded-2xl">{s.kind}</Badge></div>
                          <div className="font-medium mt-1">{s.name}</div>
                          <div className="text-sm text-gray-600 flex items-start gap-2 mt-1"><MapPin className="h-4 w-4 mt-0.5" /> {s.address}</div>
                          <div className="text-sm text-gray-700 mt-1 flex items-center gap-2"><Calendar className="h-4 w-4" /> {format(new Date(s.dateISO), "EEE, MMM d yyyy p")}</div>
                          {s.window && (
                            <div className="text-xs text-gray-500 mt-0.5">Window: {format(new Date(s.window.startISO), "p")} – {format(new Date(s.window.endISO), "p")}</div>
                          )}
                          {s.contact && (
                            <div className="text-sm text-gray-700 mt-2">
                              <div className="flex items-center gap-2"><Info className="h-4 w-4" /> {s.contact.role || "Contact"}: <span className="font-medium">{s.contact.name}</span></div>
                              <div className="flex items-center gap-2 mt-1">{s.contact.phone && (<><Phone className="h-4 w-4" /><a className="underline" href={`tel:${s.contact.phone}`}>{s.contact.phone}</a></>)}{s.contact.email && (<><Mail className="h-4 w-4 ml-3" /><a className="underline" href={`mailto:${s.contact.email}`}>{s.contact.email}</a></>)}</div>
                              {s.instructions && <div className="text-sm text-gray-600 mt-1">{s.instructions}</div>}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Pilot Cars & Escorts */}
                <Card className="shadow-none border border-gray-200 rounded-2xl">
                  <CardHeader className="pb-2"><CardTitle className="text-lg flex items-center gap-2"><Truck className="h-5 w-5" /> Pilot / Escort</CardTitle></CardHeader>
                  <CardContent className="pt-0">
                    <div className="grid md:grid-cols-2 gap-3">
                      {selected.pilot_team?.map((p, i) => (
                        <div key={i} className="border rounded-2xl p-3">
                          <div className="font-medium">{p.name} {p.company ? `– ${p.company}` : ""}</div>
                          <div className="text-sm text-gray-700 mt-1 flex items-center gap-2">{p.phone && (<><Phone className="h-4 w-4" /><a className="underline" href={`tel:${p.phone}`}>{p.phone}</a></>)}{p.email && (<><Mail className="h-4 w-4 ml-3" /><a className="underline" href={`mailto:${p.email}`}>{p.email}</a></>)}</div>
                          <div className="text-xs text-gray-500 mt-1">{p.role || "Pilot"}</div>
                          {p.notes && <div className="text-sm text-gray-600 mt-1">{p.notes}</div>}
                        </div>
                      )) || <div className="text-sm text-gray-600">No pilot team listed.</div>}
                    </div>
                  </CardContent>
                </Card>

                {/* Permits */}
                <Card className="shadow-none border border-gray-200 rounded-2xl">
                  <CardHeader className="pb-2"><CardTitle className="text-lg flex items-center gap-2"><BadgeCheck className="h-5 w-5" /> Permits</CardTitle></CardHeader>
                  <CardContent className="pt-0">
                    <div className="overflow-auto">
                      <table className="min-w-full text-sm">
                        <thead>
                          <tr className="text-gray-500">
                            <th className="text-left py-2">State</th>
                            <th className="text-left py-2">Permit #</th>
                            <th className="text-left py-2">Escort</th>
                            <th className="text-left py-2">Police</th>
                            <th className="text-left py-2">Notes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selected.permits?.map((p, i) => (
                            <tr key={i}>
                              <td className="py-2">{p.state}</td>
                              <td className="py-2">{p.number || "—"}</td>
                              <td className="py-2">{p.escort_required ? "Yes" : "No"}</td>
                              <td className="py-2">{p.police_required ? "Yes" : "No"}</td>
                              <td className="py-2">{p.notes || ""}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                {/* Notes */}
                <Card className="shadow-none border border-gray-200 rounded-2xl">
                  <CardHeader className="pb-2"><CardTitle className="text-lg flex items-center gap-2"><Info className="h-5 w-5" /> Notes</CardTitle></CardHeader>
                  <CardContent className="pt-0">
                    <div className="text-sm text-gray-700 whitespace-pre-wrap">{selected.notes || "—"}</div>
                  </CardContent>
                </Card>

                {/* Attachments (stub) */}
                {selected.attachments && selected.attachments.length > 0 && (
                  <Card className="shadow-none border border-gray-200 rounded-2xl">
                    <CardHeader className="pb-2"><CardTitle className="text-lg flex items-center gap-2"><PaperclipIcon /> Attachments</CardTitle></CardHeader>
                    <CardContent className="pt-0">
                      <ul className="list-disc pl-5 text-sm text-gray-700">
                        {selected.attachments.map((a, i) => (
                          <li key={i} className="mt-1">{a.url ? (<a className="underline text-blue-600" href={a.url} target="_blank" rel="noreferrer">{a.name}</a>) : a.name}</li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                )}

                {/* Driver Acknowledgement (printable) */}
                <div className="border rounded-2xl p-4">
                  <div className="text-sm text-gray-700">Driver Acknowledgement</div>
                  <div className="text-xs text-gray-500">By signing, driver confirms review of route, permits, escort requirements, and special instructions.</div>
                  <div className="mt-6 h-10 border-b border-gray-300 w-72"></div>
                  <div className="text-xs text-gray-500 mt-1">Signature / Date</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function PaperclipIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="h-5 w-5"
    >
      <path d="M21.44 11.05 12 20.5a6 6 0 1 1-8.49-8.49l9.19-9.19a4 4 0 1 1 5.66 5.66l-9.2 9.2a2 2 0 1 1-2.83-2.83l8.49-8.49" />
    </svg>
  );
}

// ===== Dev-time sanity checks for future->active rollover =====
(function test_isFutureTrip() {
  try {
    const now = Date.now();
    const base: Trip = {
      id: "T1",
      customer: "X",
      unit: "Driver A",
      status: "Planned",
      dims: { width_ft: 0, height_ft: 0, length_ft: 0, weight_lbs: 0 },
      stops: [{ kind: "Pickup", name: "A", address: "addr", dateISO: new Date(now + 3_600_000).toISOString() }],
      future: true,
    };
    console.assert(isFutureTrip(base, now) === true, "Expected future when first stop is in the future");

    const past: Trip = { ...base, id: "T2", stops: [{ ...base.stops[0], dateISO: new Date(now - 3_600_000).toISOString() }] };
    console.assert(isFutureTrip(past, now) === false, "Expected active when first stop time has passed");

    const equalNow: Trip = { ...base, id: "T2b", stops: [{ ...base.stops[0], dateISO: new Date(now).toISOString() }] };
    console.assert(isFutureTrip(equalNow, now) === false, "Expected active when first stop time equals now");

    const unchecked: Trip = { ...base, id: "T3", future: false };
    console.assert(isFutureTrip(unchecked, now) === false, "Unchecked future should be active");

    const noDates: Trip = { ...base, id: "T4", stops: [{ kind: "Pickup", name: "A", address: "addr", dateISO: "" }] };
    console.assert(
      isFutureTrip(noDates, now) === true,
      "No valid dates -> keep in Future (until a date is set)"
    );
  } catch (e) {
    console.warn("Future/Active rollover tests encountered an issue:", e);
  }
})();

// ===== Additional quick tests =====
(function test_helpers() {
  try {
    // earliestStopTime should pick the minimum valid time and ignore invalid dates
    const trip: Trip = {
      id: "T5",
      customer: "Y",
      unit: "Driver B",
      status: "Planned",
      dims: { width_ft: 0, height_ft: 0, length_ft: 0, weight_lbs: 0 },
      stops: [
        { kind: "Pickup", name: "S1", address: "a", dateISO: "" },
        { kind: "Stop", name: "S2", address: "b", dateISO: new Date(Date.now() + 10_000).toISOString() },
        { kind: "Delivery", name: "S3", address: "c", dateISO: new Date(Date.now() + 5_000).toISOString() },
      ],
      future: true,
    };
    const first = earliestStopTime(trip)!;
    console.assert(
      Math.abs(first - new Date(trip.stops[2].dateISO).getTime()) < 2_000,
      "earliestStopTime picks the earliest valid date"
    );

    // Links shouldn't crash with minimal data
    const url1 = gmapsDirectionsLink([
      { kind: "Pickup", name: "A", address: "San Antonio, TX", dateISO: new Date().toISOString() },
      { kind: "Delivery", name: "B", address: "Austin, TX", dateISO: new Date().toISOString() },
    ]);
    console.assert(
      url1.includes("origin=") && url1.includes("destination="),
      "gmapsDirectionsLink builds basic URL"
    );

    const url2 = inRouteLinkFromStops([
      { kind: "Pickup", name: "A", address: "San Antonio, TX", dateISO: new Date().toISOString() },
      { kind: "Delivery", name: "B", address: "Austin, TX", dateISO: new Date().toISOString() },
    ]);
    console.assert(
      url2.startsWith("inroute://searches?"),
      "inRouteLinkFromStops builds scheme URL"
    );
  } catch (e) {
    console.warn("Helper tests encountered an issue:", e);
  }
})();

