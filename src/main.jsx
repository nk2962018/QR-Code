import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import QRCode from "qrcode";
import "./styles.css";

const SUPABASE_URL_KEY = "packsight_supabase_url";
const SUPABASE_KEY = "packsight_supabase_anon_key";
const PUBLIC_URL_KEY = "packsight_public_url";

let supabaseClient = null;
async function getSupabase() {
  if (supabaseClient) return supabaseClient;
  const url = localStorage.getItem(SUPABASE_URL_KEY);
  const key = localStorage.getItem(SUPABASE_KEY);
  if (!url || !key) return null;
  const { createClient } = await import("@supabase/supabase-js");
  supabaseClient = createClient(url, key);
  return supabaseClient;
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const makeBoxCode = () => `BOX-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

function makeMoveIdCode(index = null) {
  const year = new Date().getFullYear();
  const randNum = index !== null 
    ? String(index).padStart(6, '0')
    : String(Math.floor(100000 + Math.random() * 900000));
  return `MOV-${year}-${randNum}`;
}

function getPublicAppUrl() {
  const saved = localStorage.getItem(PUBLIC_URL_KEY);
  if (saved) return saved.replace(/\/$/, "");
  if (typeof location !== "undefined" && (location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    return "https://packsight-app-qr.netlify.app";
  }
  return typeof location !== "undefined" ? location.origin.replace(/\/$/, "") : "https://packsight-app-qr.netlify.app";
}

// Configurable Location Presets
const DEFAULT_LOCATIONS = [
  { id: "loc-blr", name: "Bangalore Residence", city: "Bangalore", state: "Karnataka", country: "India", code: "BLR" },
  { id: "loc-chn", name: "Chennai Hub", city: "Chennai", state: "Tamil Nadu", country: "India", code: "CHN" },
  { id: "loc-hyd", name: "Hyderabad Depot", city: "Hyderabad", state: "Telangana", country: "India", code: "HYD" },
  { id: "loc-mum", name: "Mumbai Warehouse", city: "Mumbai", state: "Maharashtra", country: "India", code: "MUM" },
  { id: "loc-del", name: "Delhi NCR Facility", city: "Delhi", state: "Delhi", country: "India", code: "DEL" },
  { id: "loc-pun", name: "Pune Center", city: "Pune", state: "Maharashtra", country: "India", code: "PUN" }
];

// Audio feedback shutter beep
function playShutterSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.11);
  } catch (e) {
    // Audio restricted
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function App() {
  const params = new URLSearchParams(location.search);
  const publicBox = params.get("box");
  const publicItem = params.get("item");
  const moveIdParam = params.get("move");

  if (publicBox) {
    return <PublicBox boxId={publicBox} highlightItemId={publicItem} />;
  }

  if (moveIdParam) {
    return <MoveDashboard moveId={moveIdParam} onBack={() => {
      window.history.pushState({}, "", location.pathname);
      window.location.reload();
    }} />;
  }

  return <Dashboard />;
}

// Global Moves Dashboard
function Dashboard() {
  const [moves, setMoves] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedMove, setSelectedMove] = useState(null);
  const [newMoveOpen, setNewMoveOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const loadData = async () => {
    setLoading(true);
    try {
      const sb = await getSupabase();
      if (!sb) {
        setMoves(JSON.parse(localStorage.getItem("packsight_demo_moves") || "[]"));
        setLocations(JSON.parse(localStorage.getItem("packsight_demo_locations") || JSON.stringify(DEFAULT_LOCATIONS)));
        return;
      }
      
      // Load locations
      const { data: locs, error: locErr } = await sb.from("locations").select("*");
      if (!locErr && locs) setLocations(locs);
      else setLocations(DEFAULT_LOCATIONS);

      // Load moves with box stats
      const { data: mData, error: mErr } = await sb.from("moves").select(`
        *,
        origin:origin_location_id(*),
        destination:destination_location_id(*),
        boxes(*)
      `).order("created_at", { ascending: false });

      if (mErr) throw mErr;
      setMoves(mData || []);
    } catch (e) {
      console.warn("Supabase fetch warning, using fallback:", e.message);
      setMoves(JSON.parse(localStorage.getItem("packsight_demo_moves") || "[]"));
      setLocations(JSON.parse(localStorage.getItem("packsight_demo_locations") || JSON.stringify(DEFAULT_LOCATIONS)));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openMoveDashboard = (move) => {
    const url = new URL(window.location);
    url.searchParams.set("move", move.id);
    window.history.pushState({}, "", url);
    setSelectedMove(move);
  };

  const deleteMove = async (move, e) => {
    e.stopPropagation();
    if (!confirm(`Delete Move "${move.move_id_code} - ${move.customer_name}"?`)) return;
    try {
      const sb = await getSupabase();
      if (sb) {
        await sb.from("moves").delete().eq("id", move.id);
      } else {
        const next = moves.filter(m => m.id !== move.id);
        localStorage.setItem("packsight_demo_moves", JSON.stringify(next));
      }
      loadData();
    } catch (err) {
      setMessage(err.message);
    }
  };

  if (selectedMove) {
    return (
      <MoveDashboard
        moveId={selectedMove.id}
        initialMove={selectedMove}
        onBack={() => {
          window.history.pushState({}, "", location.pathname);
          setSelectedMove(null);
          loadData();
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div onClick={() => window.location.href = location.pathname} className="brand">
          📦 PackSight
        </div>
        <div className="top-actions">
          <button className="btn secondary" onClick={() => setSetupOpen(true)}>
            ☁️ Cloud setup
          </button>
          <button className="btn cta-record-btn" onClick={() => setCameraOpen(true)}>
            🔴 Hands-Free Packing
          </button>
          <button className="btn primary" onClick={() => setNewMoveOpen(true)}>
            + New Move
          </button>
        </div>
      </header>

      <main className="container">
        {message && (
          <div className="alert">
            <span>{message}</span>
            <button onClick={() => setMessage("")}>×</button>
          </div>
        )}

        <section className="hero">
          <div>
            <p className="eyebrow">CUSTOMER PACKING & MOVE MANAGEMENT</p>
            <h1>Pack once. Track every customer move.</h1>
            <p>
              Set up customer moves with origin and destination locations, track packed vs in-progress boxes, and record items hands-free with auto-generated QR labels!
            </p>
            
            <div className="hero-cta-group">
              <button className="btn primary" style={{ padding: "14px 22px", fontSize: "15px" }} onClick={() => setNewMoveOpen(true)}>
                + Create New Move
              </button>
              <button className="btn cta-record-btn" onClick={() => setCameraOpen(true)}>
                🔴 Hands-Free Camera Packing
              </button>
            </div>
          </div>
          <div className="hero-stat">
            <strong>{moves.length}</strong>
            <span>Active Moves</span>
          </div>
        </section>

        <div className="section-heading">
          <h2>Customer Moves</h2>
          <span>{loading ? "Loading moves…" : `${moves.length} total moves`}</span>
        </div>

        {moves.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">🚚</div>
            <h3>No Customer Moves Setup Yet</h3>
            <p>Create your first move by entering customer details, origin, and destination locations.</p>

            <button className="btn primary" style={{ padding: "14px 22px" }} onClick={() => setNewMoveOpen(true)}>
              + Create First Move
            </button>
          </div>
        ) : (
          <div className="move-grid">
            {moves.map(move => (
              <MoveCard
                key={move.id}
                move={move}
                onOpen={() => openMoveDashboard(move)}
                onDelete={(e) => deleteMove(move, e)}
              />
            ))}
          </div>
        )}
      </main>

      {newMoveOpen && (
        <NewMoveModal
          locations={locations}
          onClose={() => setNewMoveOpen(false)}
          onMoveCreated={(createdMove) => {
            setNewMoveOpen(false);
            openMoveDashboard(createdMove);
          }}
        />
      )}

      {cameraOpen && (
        <CameraCaptureModal
          boxes={[]}
          initialBox={null}
          onClose={() => setCameraOpen(false)}
          onCreateBox={null}
          onItemAdded={() => loadData()}
        />
      )}

      {setupOpen && (
        <CloudSetup
          onClose={() => setSetupOpen(false)}
          onSaved={() => {
            setSetupOpen(false);
            supabaseClient = null;
            loadData();
          }}
        />
      )}
    </div>
  );
}

function MoveCard({ move, onOpen, onDelete }) {
  const boxes = move.boxes || JSON.parse(localStorage.getItem(`packsight_boxes_${move.id}`) || "[]");
  const totalBoxes = boxes.length;
  const packedBoxes = boxes.filter(b => b.status === "Packed").length;
  const inProgressBoxes = totalBoxes - packedBoxes;

  const originName = move.origin?.name || move.origin_name || "Origin";
  const originCode = move.origin?.code || move.origin_code || "ORG";
  const destName = move.destination?.name || move.destination_name || "Destination";
  const destCode = move.destination?.code || move.destination_code || "DEST";

  return (
    <article className="move-card" onClick={onOpen} style={{ cursor: "pointer" }}>
      <div className="move-card-header">
        <span className="move-code-badge">{move.move_id_code}</span>
        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
          <span className={`status-tag ${move.status === "Packed" ? "packed" : "in-progress"}`}>
            {move.status || "In Progress"}
          </span>
          <button className="icon-btn" onClick={onDelete} title="Delete move">
            ×
          </button>
        </div>
      </div>

      <h3>{move.customer_name}</h3>
      {move.customer_ref && <div className="customer-ref">Ref: {move.customer_ref}</div>}

      <div className="route-banner">
        <div className="route-point">
          <small>{originCode}</small>
          <strong>{originName}</strong>
        </div>
        <div className="route-arrow">➔</div>
        <div className="route-point" style={{ textAlign: "right" }}>
          <small>{destCode}</small>
          <strong>{destName}</strong>
        </div>
      </div>

      <div className="move-card-stats">
        <div className="stat-pill">
          <strong>{totalBoxes}</strong>
          <span>Total Boxes</span>
        </div>
        <div className="stat-pill">
          <strong>{inProgressBoxes}</strong>
          <span>In Progress</span>
        </div>
        <div className="stat-pill">
          <strong>{packedBoxes}</strong>
          <span>Packed</span>
        </div>
      </div>
    </article>
  );
}

// New Move Setup Wizard Modal
function NewMoveModal({ locations, onClose, onMoveCreated }) {
  const [customerName, setCustomerName] = useState("");
  const [customerRef, setCustomerRef] = useState("");
  const [packingDate, setPackingDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");

  // Origin Location
  const [originMode, setOriginMode] = useState("preset"); // 'preset' or 'custom'
  const [selectedOriginId, setSelectedOriginId] = useState(locations[0]?.id || "");
  const [customOrigin, setCustomOrigin] = useState({ name: "", city: "", state: "", country: "India", code: "" });

  // Destination Location
  const [destMode, setDestMode] = useState("preset");
  const [selectedDestId, setSelectedDestId] = useState(locations[1]?.id || locations[0]?.id || "");
  const [customDest, setCustomDest] = useState({ name: "", city: "", state: "", country: "India", code: "" });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});

  const generatedCode = useMemo(() => makeMoveIdCode(), []);

  // Presets list
  const presetList = useMemo(() => {
    return locations.length > 0 ? locations : DEFAULT_LOCATIONS;
  }, [locations]);

  const validate = () => {
    const errs = {};
    if (!customerName.trim()) {
      errs.customerName = "Customer Name is required.";
    }

    // Origin validation
    if (originMode === "custom") {
      if (!customOrigin.name.trim()) errs.originName = "Origin Location Name is required.";
      if (!customOrigin.city.trim()) errs.originCity = "Origin City is required.";
      if (!customOrigin.code.trim()) errs.originCode = "Origin Location Code is required (e.g. BLR).";
    } else if (!selectedOriginId) {
      errs.origin = "Please select an Origin Location.";
    }

    // Destination validation
    if (destMode === "custom") {
      if (!customDest.name.trim()) errs.destName = "Destination Location Name is required.";
      if (!customDest.city.trim()) errs.destCity = "Destination City is required.";
      if (!customDest.code.trim()) errs.destCode = "Destination Location Code is required (e.g. MUM).";
    } else if (!selectedDestId) {
      errs.dest = "Please select a Destination Location.";
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const sb = await getSupabase();

      // Resolve Origin Location Object
      let originObj = null;
      if (originMode === "preset") {
        originObj = presetList.find(l => l.id === selectedOriginId) || presetList[0];
      } else {
        const newLoc = { id: uid(), ...customOrigin, code: customOrigin.code.toUpperCase() };
        if (sb) {
          const { data } = await sb.from("locations").insert(newLoc).select().single();
          originObj = data || newLoc;
        } else {
          originObj = newLoc;
        }
      }

      // Resolve Destination Location Object
      let destObj = null;
      if (destMode === "preset") {
        destObj = presetList.find(l => l.id === selectedDestId) || presetList[1] || presetList[0];
      } else {
        const newLoc = { id: uid(), ...customDest, code: customDest.code.toUpperCase() };
        if (sb) {
          const { data } = await sb.from("locations").insert(newLoc).select().single();
          destObj = data || newLoc;
        } else {
          destObj = newLoc;
        }
      }

      const newMove = {
        id: uid(),
        move_id_code: generatedCode,
        customer_name: customerName.trim(),
        customer_ref: customerRef.trim(),
        origin_location_id: originObj?.id,
        destination_location_id: destObj?.id,
        origin_name: originObj?.name,
        origin_code: originObj?.code,
        destination_name: destObj?.name,
        destination_code: destObj?.code,
        origin: originObj,
        destination: destObj,
        packing_date: packingDate,
        notes: notes.trim(),
        status: "In Progress",
        created_at: new Date().toISOString(),
        boxes: []
      };

      if (sb) {
        const { data, error } = await sb.from("moves").insert({
          id: newMove.id,
          move_id_code: newMove.move_id_code,
          customer_name: newMove.customer_name,
          customer_ref: newMove.customer_ref,
          origin_location_id: newMove.origin_location_id,
          destination_location_id: newMove.destination_location_id,
          packing_date: newMove.packing_date,
          notes: newMove.notes,
          status: "In Progress"
        }).select(`
          *,
          origin:origin_location_id(*),
          destination:destination_location_id(*)
        `).single();
        if (error) throw error;
        onMoveCreated(data || newMove);
      } else {
        const existingMoves = JSON.parse(localStorage.getItem("packsight_demo_moves") || "[]");
        const nextMoves = [newMove, ...existingMoves];
        localStorage.setItem("packsight_demo_moves", JSON.stringify(nextMoves));

        // Save locations if custom
        const existingLocs = JSON.parse(localStorage.getItem("packsight_demo_locations") || JSON.stringify(DEFAULT_LOCATIONS));
        localStorage.setItem("packsight_demo_locations", JSON.stringify([originObj, destObj, ...existingLocs]));

        onMoveCreated(newMove);
      }
    } catch (err) {
      alert("Error creating move: " + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal large">
        <div className="modal-header">
          <div>
            <span className="eyebrow">NEW CUSTOMER MOVE SETUP</span>
            <h2>Create New Move</h2>
          </div>
          <button className="close" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ background: "#f8fafc", padding: "12px 16px", borderRadius: "12px", border: "1px solid #e2e8f0", marginBottom: "18px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "13px", color: "#64748b" }}>Auto-generated Move ID:</span>
            <span className="move-code-badge" style={{ fontSize: "14px" }}>{generatedCode}</span>
          </div>

          {/* Section 1: Customer Details */}
          <div className="form-section-title">1. Customer Information</div>
          <div className="form-grid-2">
            <label>
              Customer Name <span style={{ color: "#dc2626" }}>*</span>
              <input
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                placeholder="e.g. Rajesh Kumar"
              />
              {errors.customerName && <span className="field-error">{errors.customerName}</span>}
            </label>

            <label>
              Customer Reference / Job #
              <input
                value={customerRef}
                onChange={e => setCustomerRef(e.target.value)}
                placeholder="e.g. CUST-REF-9942"
              />
            </label>
          </div>

          <div className="form-grid-2">
            <label>
              Packing Date
              <input
                type="date"
                value={packingDate}
                onChange={e => setPackingDate(e.target.value)}
              />
            </label>

            <label>
              Notes / Special Instructions
              <input
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="e.g. Handle glassware with care"
              />
            </label>
          </div>

          {/* Section 2: Origin Location */}
          <div className="form-section-title" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>2. Origin Location <span style={{ color: "#dc2626" }}>*</span></span>
            <div style={{ display: "flex", gap: "6px" }}>
              <button
                type="button"
                className={`tag-btn ${originMode === "preset" ? "selected" : ""}`}
                onClick={() => setOriginMode("preset")}
              >
                Preset List
              </button>
              <button
                type="button"
                className={`tag-btn ${originMode === "custom" ? "selected" : ""}`}
                onClick={() => setOriginMode("custom")}
              >
                + New Location
              </button>
            </div>
          </div>

          {originMode === "preset" ? (
            <div>
              <div className="location-preset-row">
                {presetList.map(loc => (
                  <button
                    key={loc.id}
                    type="button"
                    className={`loc-chip ${selectedOriginId === loc.id ? "selected" : ""}`}
                    onClick={() => setSelectedOriginId(loc.id)}
                  >
                    <code>{loc.code}</code> {loc.name} ({loc.city})
                  </button>
                ))}
              </div>
              {errors.origin && <span className="field-error">{errors.origin}</span>}
            </div>
          ) : (
            <div style={{ background: "#f8fafc", padding: "14px", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
              <div className="form-grid-2">
                <label>
                  Location Name *
                  <input
                    value={customOrigin.name}
                    onChange={e => setCustomOrigin({ ...customOrigin, name: e.target.value })}
                    placeholder="e.g. Whitefield Residence"
                  />
                  {errors.originName && <span className="field-error">{errors.originName}</span>}
                </label>
                <label>
                  City *
                  <input
                    value={customOrigin.city}
                    onChange={e => setCustomOrigin({ ...customOrigin, city: e.target.value })}
                    placeholder="e.g. Bangalore"
                  />
                  {errors.originCity && <span className="field-error">{errors.originCity}</span>}
                </label>
              </div>
              <div className="form-grid-2">
                <label>
                  Location Code (e.g. BLR, MUM) *
                  <input
                    value={customOrigin.code}
                    onChange={e => setCustomOrigin({ ...customOrigin, code: e.target.value.toUpperCase() })}
                    placeholder="e.g. BLR"
                    maxLength={6}
                  />
                  {errors.originCode && <span className="field-error">{errors.originCode}</span>}
                </label>
                <label>
                  State
                  <input
                    value={customOrigin.state}
                    onChange={e => setCustomOrigin({ ...customOrigin, state: e.target.value })}
                    placeholder="e.g. Karnataka"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Section 3: Destination Location */}
          <div className="form-section-title" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "24px" }}>
            <span>3. Destination Location <span style={{ color: "#dc2626" }}>*</span></span>
            <div style={{ display: "flex", gap: "6px" }}>
              <button
                type="button"
                className={`tag-btn ${destMode === "preset" ? "selected" : ""}`}
                onClick={() => setDestMode("preset")}
              >
                Preset List
              </button>
              <button
                type="button"
                className={`tag-btn ${destMode === "custom" ? "selected" : ""}`}
                onClick={() => setDestMode("custom")}
              >
                + New Location
              </button>
            </div>
          </div>

          {destMode === "preset" ? (
            <div>
              <div className="location-preset-row">
                {presetList.map(loc => (
                  <button
                    key={loc.id}
                    type="button"
                    className={`loc-chip ${selectedDestId === loc.id ? "selected" : ""}`}
                    onClick={() => setSelectedDestId(loc.id)}
                  >
                    <code>{loc.code}</code> {loc.name} ({loc.city})
                  </button>
                ))}
              </div>
              {errors.dest && <span className="field-error">{errors.dest}</span>}
            </div>
          ) : (
            <div style={{ background: "#f8fafc", padding: "14px", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
              <div className="form-grid-2">
                <label>
                  Location Name *
                  <input
                    value={customDest.name}
                    onChange={e => setCustomDest({ ...customDest, name: e.target.value })}
                    placeholder="e.g. Bandra Apartment"
                  />
                  {errors.destName && <span className="field-error">{errors.destName}</span>}
                </label>
                <label>
                  City *
                  <input
                    value={customDest.city}
                    onChange={e => setCustomDest({ ...customDest, city: e.target.value })}
                    placeholder="e.g. Mumbai"
                  />
                  {errors.destCity && <span className="field-error">{errors.destCity}</span>}
                </label>
              </div>
              <div className="form-grid-2">
                <label>
                  Location Code (e.g. MUM, CHN) *
                  <input
                    value={customDest.code}
                    onChange={e => setCustomDest({ ...customDest, code: e.target.value.toUpperCase() })}
                    placeholder="e.g. MUM"
                    maxLength={6}
                  />
                  {errors.destCode && <span className="field-error">{errors.destCode}</span>}
                </label>
                <label>
                  State
                  <input
                    value={customDest.state}
                    onChange={e => setCustomDest({ ...customDest, state: e.target.value })}
                    placeholder="e.g. Maharashtra"
                  />
                </label>
              </div>
            </div>
          )}

          <div className="modal-actions" style={{ marginTop: "28px" }}>
            <button type="button" className="btn secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={isSubmitting} style={{ padding: "12px 24px" }}>
              {isSubmitting ? "⏳ Creating Move…" : "🚀 Create Move"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Move Dashboard View
function MoveDashboard({ moveId, initialMove, onBack }) {
  const [move, setMove] = useState(initialMove || null);
  const [boxes, setBoxes] = useState([]);
  const [selectedBox, setSelectedBox] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [createBoxOpen, setCreateBoxOpen] = useState(false);
  const [loading, setLoading] = useState(!initialMove);
  const [message, setMessage] = useState("");

  const loadMoveData = async () => {
    setLoading(true);
    try {
      const sb = await getSupabase();
      if (!sb) {
        const moves = JSON.parse(localStorage.getItem("packsight_demo_moves") || "[]");
        const found = moves.find(m => m.id === moveId);
        if (found) setMove(found);
        const bxs = JSON.parse(localStorage.getItem(`packsight_boxes_${moveId}`) || "[]");
        setBoxes(bxs);
        return;
      }

      const { data: mData, error: mErr } = await sb.from("moves").select(`
        *,
        origin:origin_location_id(*),
        destination:destination_location_id(*)
      `).eq("id", moveId).single();

      if (mErr) throw mErr;
      setMove(mData);

      const { data: bData, error: bErr } = await sb.from("boxes").select("*").eq("move_id", moveId).order("created_at", { ascending: false });
      if (!bErr) setBoxes(bData || []);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMoveData();
  }, [moveId]);

  const toggleBoxStatus = async (box) => {
    const nextStatus = box.status === "Packed" ? "In Progress" : "Packed";
    try {
      const sb = await getSupabase();
      if (sb) {
        await sb.from("boxes").update({ status: nextStatus }).eq("id", box.id);
      } else {
        const updated = boxes.map(b => b.id === box.id ? { ...b, status: nextStatus } : b);
        localStorage.setItem(`packsight_boxes_${moveId}`, JSON.stringify(updated));
      }
      loadMoveData();
    } catch (e) {
      setMessage(e.message);
    }
  };

  const deleteBox = async (box) => {
    if (!confirm(`Delete box "${box.name}"?`)) return;
    try {
      const sb = await getSupabase();
      if (sb) {
        await sb.from("boxes").delete().eq("id", box.id);
      } else {
        const next = boxes.filter(b => b.id !== box.id);
        localStorage.setItem(`packsight_boxes_${moveId}`, JSON.stringify(next));
      }
      loadMoveData();
    } catch (e) {
      setMessage(e.message);
    }
  };

  if (loading && !move) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <div className="brand" onClick={onBack}>📦 PackSight</div>
        </header>
        <div className="container" style={{ textAlign: "center", padding: "80px" }}>
          <h2>Loading Move details…</h2>
        </div>
      </div>
    );
  }

  if (!move) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <div className="brand" onClick={onBack}>📦 PackSight</div>
        </header>
        <div className="container">
          <div className="alert">Move not found. <button onClick={onBack}>Back to Moves</button></div>
        </div>
      </div>
    );
  }

  const originName = move.origin?.name || move.origin_name || "Origin";
  const originCode = move.origin?.code || move.origin_code || "ORG";
  const originCity = move.origin?.city || "";

  const destName = move.destination?.name || move.destination_name || "Destination";
  const destCode = move.destination?.code || move.destination_code || "DEST";
  const destCity = move.destination?.city || "";

  const totalBoxes = boxes.length;
  const packedBoxes = boxes.filter(b => b.status === "Packed").length;
  const inProgressBoxes = totalBoxes - packedBoxes;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand" onClick={onBack}>
          📦 PackSight
        </div>
        <div className="top-actions">
          <button className="btn secondary" onClick={onBack}>
            ← All Moves
          </button>
          <button className="btn cta-record-btn" onClick={() => setCameraOpen(true)}>
            🔴 Start Recording Items
          </button>
          <button className="btn primary" onClick={() => setCreateBoxOpen(true)}>
            + Add Box to Move
          </button>
        </div>
      </header>

      <main className="container">
        {message && (
          <div className="alert">
            <span>{message}</span>
            <button onClick={() => setMessage("")}>×</button>
          </div>
        )}

        {/* Move Header & Details */}
        <div className="move-dashboard-header">
          <div className="move-dh-top">
            <div className="move-dh-title">
              <span className="move-code-badge" style={{ fontSize: "13px" }}>{move.move_id_code}</span>
              <h1>{move.customer_name}</h1>
              {move.customer_ref && <span className="pill">Ref: {move.customer_ref}</span>}
            </div>

            <span className={`status-tag ${move.status === "Packed" ? "packed" : "in-progress"}`} style={{ fontSize: "13px", padding: "6px 14px" }}>
              {move.status || "In Progress"}
            </span>
          </div>

          <div className="move-dh-route">
            <div className="loc-box">
              <span className="code">ORIGIN [{originCode}]</span>
              <strong>{originName}</strong>
              <small>{originCity}</small>
            </div>
            <div className="route-arrow" style={{ fontSize: "24px" }}>➔</div>
            <div className="loc-box">
              <span className="code">DESTINATION [{destCode}]</span>
              <strong>{destName}</strong>
              <small>{destCity}</small>
            </div>
          </div>

          {(move.packing_date || move.notes) && (
            <div style={{ display: "flex", gap: "20px", fontSize: "13px", color: "#64748b", marginTop: "10px" }}>
              {move.packing_date && <div>📅 Packing Date: <strong>{move.packing_date}</strong></div>}
              {move.notes && <div>📝 Notes: <strong>{move.notes}</strong></div>}
            </div>
          )}
        </div>

        {/* Move Statistics Cards */}
        <div className="move-stats-grid">
          <div className="move-stat-card">
            <div className="move-stat-icon">📦</div>
            <div className="move-stat-info">
              <strong>{totalBoxes}</strong>
              <span>Total Boxes</span>
            </div>
          </div>

          <div className="move-stat-card">
            <div className="move-stat-icon" style={{ background: "#fef3c7", color: "#d97706" }}>⏱️</div>
            <div className="move-stat-info">
              <strong>{inProgressBoxes}</strong>
              <span>Boxes In Progress</span>
            </div>
          </div>

          <div className="move-stat-card">
            <div className="move-stat-icon" style={{ background: "#dcfce7", color: "#166534" }}>✅</div>
            <div className="move-stat-info">
              <strong>{packedBoxes}</strong>
              <span>Packed Boxes</span>
            </div>
          </div>
        </div>

        {/* Boxes Section */}
        <div className="section-heading">
          <h2>Move Boxes ({boxes.length})</h2>
          <div style={{ display: "flex", gap: "10px" }}>
            <button className="btn cta-record-btn" onClick={() => setCameraOpen(true)}>
              🔴 Record Items Hands-Free
            </button>
            <button className="btn primary" onClick={() => setCreateBoxOpen(true)}>
              + Add Box
            </button>
          </div>
        </div>

        {boxes.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">📦</div>
            <h3>No Boxes in this Move</h3>
            <p>Add a box to this move by selecting a location, then start recording items or printing QR labels.</p>
            <button className="btn primary" onClick={() => setCreateBoxOpen(true)}>
              + Add First Box
            </button>
          </div>
        ) : (
          <div className="box-grid">
            {boxes.map(box => (
              <article key={box.id} className="box-card">
                <div className="box-card-top">
                  <div className="box-icon">📦</div>
                  <div style={{ padding: "14px 16px 0", flex: 1 }}>
                    <div className="card-row">
                      <span className="pill">{box.code}</span>
                      <button
                        className={`status-tag ${box.status === "Packed" ? "packed" : "in-progress"}`}
                        style={{ border: 0, cursor: "pointer" }}
                        onClick={() => toggleBoxStatus(box)}
                      >
                        {box.status || "In Progress"}
                      </button>
                    </div>
                  </div>
                </div>
                <div className="box-card-body">
                  <h3>{box.name}</h3>
                  <p>{box.description || "Move storage box"}</p>
                  <div className="box-card-actions">
                    <button
                      className="btn cta-record-btn"
                      style={{ fontSize: "11px", padding: "8px" }}
                      onClick={() => {
                        setSelectedBox(box);
                        setCameraOpen(true);
                      }}
                    >
                      🔴 Record Items
                    </button>
                    <button className="btn dark" onClick={() => setSelectedBox(box)}>
                      Open →
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {createBoxOpen && (
        <CreateBoxModal
          move={move}
          onClose={() => setCreateBoxOpen(false)}
          onBoxCreated={() => {
            setCreateBoxOpen(false);
            loadMoveData();
          }}
        />
      )}

      {selectedBox && (
        <BoxEditor
          box={selectedBox}
          onClose={() => setSelectedBox(null)}
          onLaunchCamera={() => {
            setCameraOpen(true);
          }}
        />
      )}

      {cameraOpen && (
        <CameraCaptureModal
          boxes={boxes}
          initialBox={selectedBox || boxes[0] || null}
          onClose={() => setCameraOpen(false)}
          onCreateBox={null}
          onItemAdded={() => loadMoveData()}
        />
      )}
    </div>
  );
}

// Modal for Creating Box linked to a Location & Move
function CreateBoxModal({ move, onClose, onBoxCreated }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedLocationId, setSelectedLocationId] = useState(move.origin_location_id || "");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const locationsOptions = [
    { id: move.origin_location_id || "origin", name: `Origin: ${move.origin?.name || move.origin_name || 'Origin'}` },
    { id: move.destination_location_id || "dest", name: `Destination: ${move.destination?.name || move.destination_name || 'Destination'}` }
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return alert("Box name is required");

    setIsSubmitting(true);
    try {
      const box = {
        id: uid(),
        move_id: move.id,
        location_id: selectedLocationId,
        code: makeBoxCode(),
        name: name.trim(),
        description: description.trim(),
        status: "In Progress",
        created_at: new Date().toISOString()
      };

      const sb = await getSupabase();
      if (sb) {
        const { error } = await sb.from("boxes").insert({
          id: box.id,
          move_id: box.move_id,
          location_id: box.location_id,
          code: box.code,
          name: box.name,
          description: box.description,
          status: box.status
        });
        if (error) throw error;
      } else {
        const existing = JSON.parse(localStorage.getItem(`packsight_boxes_${move.id}`) || "[]");
        localStorage.setItem(`packsight_boxes_${move.id}`, JSON.stringify([box, ...existing]));
      }
      onBoxCreated();
    } catch (e) {
      alert(e.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <div className="modal-header">
          <div>
            <span className="eyebrow">ADD BOX TO MOVE</span>
            <h2>Create New Box</h2>
          </div>
          <button className="close" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <label>
            Select Box Location <span style={{ color: "#dc2626" }}>*</span>
            <select value={selectedLocationId} onChange={e => setSelectedLocationId(e.target.value)}>
              {locationsOptions.map(loc => (
                <option key={loc.id} value={loc.id}>📍 {loc.name}</option>
              ))}
            </select>
          </label>

          <label>
            Box Name <span style={{ color: "#dc2626" }}>*</span>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Master Bedroom Fragile Electronics"
              required
            />
          </label>

          <label>
            Description / Category
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="e.g. Fragile glass, TV cables, bedding"
            />
          </label>

          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={isSubmitting}>
              {isSubmitting ? "Creating…" : "+ Create Box"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Hands-Free Auto Drop Capture Studio
function CameraCaptureModal({ boxes, initialBox, onClose, onCreateBox, onItemAdded }) {
  const [selectedBoxId, setSelectedBoxId] = useState(
    initialBox ? initialBox.id : boxes.length > 0 ? boxes[0].id : ""
  );
  const [facingMode, setFacingMode] = useState("environment");
  const [cameraActive, setCameraActive] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [motionLevel, setMotionLevel] = useState(0);
  const [isMotionActive, setIsMotionActive] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);

  const [sessionItems, setSessionItems] = useState([]);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [generatedQr, setGeneratedQr] = useState("");
  const [generatedBox, setGeneratedBox] = useState(null);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const uploadInputRef = useRef(null);

  const activeBox = useMemo(() => {
    return boxes.find(b => b.id === selectedBoxId) || initialBox || null;
  }, [boxes, selectedBoxId, initialBox]);

  const startCamera = async () => {
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
      } catch (err2) {
        setCameraActive(false);
      }
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, [facingMode]);

  const captureFromVideo = () => {
    if (!videoRef.current || !cameraActive) return null;
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.88);
  };

  const triggerShutterFeedback = () => {
    setShutterFlash(true);
    playShutterSound();
    setTimeout(() => setShutterFlash(false), 350);
  };

  const addAutoCapturedItem = (photoUrl, nameHint = null) => {
    const count = sessionItems.length + 1;
    const newItem = {
      id: uid(),
      name: nameHint || `Item #${count}`,
      photo_url: photoUrl,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    };
    setSessionItems(prev => [...prev, newItem]);
  };

  // Motion detector loop
  useEffect(() => {
    if (!isRecording || !cameraActive || !videoRef.current) return;

    let animId;
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 120;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const threshold = 18;
    let prevPixels = null;
    let motionTriggered = false;
    let settledCounter = 0;
    let cooldownUntil = 0;

    const checkFrame = () => {
      if (video.readyState >= 2) {
        ctx.drawImage(video, 0, 0, 160, 120);
        const imgData = ctx.getImageData(0, 0, 160, 120);
        const pixels = imgData.data;

        if (prevPixels && Date.now() > cooldownUntil) {
          let diffSum = 0;
          let count = 0;
          for (let i = 0; i < pixels.length; i += 16) {
            const d = Math.abs(pixels[i] - prevPixels[i]) +
                      Math.abs(pixels[i+1] - prevPixels[i+1]) +
                      Math.abs(pixels[i+2] - prevPixels[i+2]);
            diffSum += d;
            count++;
          }
          const avg = diffSum / count;
          setMotionLevel(Math.min(100, Math.round(avg * 2.5)));

          if (avg > threshold) {
            motionTriggered = true;
            settledCounter = 0;
            setIsMotionActive(true);
          } else if (motionTriggered) {
            settledCounter++;
            if (settledCounter >= 8) {
              motionTriggered = false;
              setIsMotionActive(false);
              cooldownUntil = Date.now() + 2500;

              const photo = captureFromVideo();
              if (photo) {
                triggerShutterFeedback();
                addAutoCapturedItem(photo);
              }
            }
          } else {
            setIsMotionActive(false);
          }
        }
        prevPixels = pixels;
      }
      animId = requestAnimationFrame(checkFrame);
    };

    animId = requestAnimationFrame(checkFrame);
    return () => cancelAnimationFrame(animId);
  }, [isRecording, cameraActive, sessionItems.length]);

  const handleBatchFileUpload = async (files) => {
    if (!files || files.length === 0) return;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.type.startsWith("image/")) {
        const dataUrl = await fileToDataUrl(file);
        const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
        addAutoCapturedItem(dataUrl, cleanName);
      }
    }
  };

  const handleFinalGenerateQR = async () => {
    if (sessionItems.length === 0) {
      alert("Please record or upload at least 1 item before generating the QR code.");
      return;
    }

    setIsSavingAll(true);
    try {
      let boxToUse = activeBox;
      if (!boxToUse && onCreateBox) {
        boxToUse = await onCreateBox("Hands-Free Packed Box");
      }

      if (!boxToUse) {
        alert("Please select or create a box first.");
        setIsSavingAll(false);
        return;
      }

      const sb = await getSupabase();

      for (const item of sessionItems) {
        let finalPhotoUrl = item.photo_url;
        if (sb && item.photo_url) {
          try {
            const blob = await fetch(item.photo_url).then(r => r.blob());
            const path = `${boxToUse.id}/${item.id}.jpg`;
            const { error: uploadError } = await sb.storage
              .from("box-item-photos")
              .upload(path, blob, { contentType: blob.type || "image/jpeg" });
            if (!uploadError) {
              const { data } = sb.storage.from("box-item-photos").getPublicUrl(path);
              finalPhotoUrl = data.publicUrl;
            }
          } catch (e) {
            console.error("Storage upload error:", e);
          }

          await sb.from("box_items").insert({
            id: item.id,
            box_id: boxToUse.id,
            name: item.name,
            notes: `Auto-captured at ${item.time}`,
            photo_url: finalPhotoUrl
          });
        } else {
          const key = `packsight_items_${boxToUse.id}`;
          const existing = JSON.parse(localStorage.getItem(key) || "[]");
          localStorage.setItem(key, JSON.stringify([...existing, { ...item, box_id: boxToUse.id, photo_url: finalPhotoUrl }]));
        }
      }

      const publicBase = getPublicAppUrl();
      const boxPublicUrl = `${publicBase}/?box=${encodeURIComponent(boxToUse.id)}`;
      const qrDataUrl = await QRCode.toDataURL(boxPublicUrl, { width: 380, margin: 2 });

      setGeneratedBox(boxToUse);
      setGeneratedQr(qrDataUrl);
      setIsRecording(false);
      if (onItemAdded) onItemAdded();
    } catch (err) {
      alert("Error generating QR code: " + err.message);
    } finally {
      setIsSavingAll(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal xlarge">
        <div className="modal-header">
          <div>
            <span className="eyebrow">HANDS-FREE PACKING SESSION</span>
            <h2>📦 Item Drop Camera & QR Studio</h2>
          </div>
          <button className="close" onClick={onClose}>×</button>
        </div>

        <div className="modal-cta-bar">
          <div className="modal-cta-left">
            <button
              className={`btn cta-record-btn ${isRecording ? "recording" : ""}`}
              onClick={() => setIsRecording(!isRecording)}
            >
              {isRecording ? "🛑 Stop Hands-Free Recording" : "🔴 1. Start Recording Items"}
            </button>

            <button
              className="btn cta-upload-btn"
              onClick={() => uploadInputRef.current && uploadInputRef.current.click()}
            >
              📁 2. Upload Items
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: "none" }}
              onChange={(e) => handleBatchFileUpload(e.target.files)}
            />
          </div>

          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <label style={{ margin: 0, fontWeight: "600", fontSize: "13px" }}>
              Target Box:
              <select
                value={selectedBoxId}
                onChange={(e) => setSelectedBoxId(e.target.value)}
                style={{ display: "inline-block", width: "auto", marginLeft: "6px" }}
              >
                {boxes.length === 0 && <option value="">No boxes (create box first)</option>}
                {boxes.map((b) => (
                  <option key={b.id} value={b.id}>
                    📦 {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="camera-scanner-grid">
          <div className="camera-viewport-container">
            <div className="camera-status-bar">
              <div className={`status-badge ${isRecording ? "recording" : isMotionActive ? "motion-active" : ""}`}>
                <span className="status-dot"></span>
                {isRecording ? (isMotionActive ? "⚡ Motion Detected! Drop item…" : "🔴 Hands-Free Recording Active") : "Camera Live"}
              </div>
              <button
                className="tag-btn"
                style={{ background: "rgba(255,255,255,0.15)", color: "#fff", border: "0" }}
                onClick={() => setFacingMode(prev => (prev === "user" ? "environment" : "user"))}
              >
                🔄 Flip Camera
              </button>
            </div>

            <div
              className={`camera-viewport ${isRecording ? "recording-active" : ""} ${isMotionActive ? "motion-triggered" : ""}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleBatchFileUpload(e.dataTransfer.files);
              }}
            >
              {shutterFlash && <div className="shutter-flash" />}

              <video ref={videoRef} playsInline autoPlay muted className="video-stream" style={{ display: cameraActive ? "block" : "none" }} />
              
              {!cameraActive && (
                <div style={{ textAlign: "center", padding: "30px", color: "#94a3b8" }}>
                  <div style={{ fontSize: "48px", marginBottom: "10px" }}>📸</div>
                  <p style={{ margin: "0 0 6px", fontWeight: "600", color: "#f8fafc" }}>
                    Enable WebCam or Upload Photos Above
                  </p>
                </div>
              )}

              <div className="viewfinder-overlay">
                <div className="vf-corner vf-tl"></div>
                <div className="vf-corner vf-tr"></div>
                <div className="vf-corner vf-bl"></div>
                <div className="vf-corner vf-br"></div>
                <div className="drop-prompt-banner">
                  {isRecording ? (
                    <span>🙌 Hands-Free Mode: Drop items into camera view one by one</span>
                  ) : (
                    <span>Click 🔴 Start Recording Items to pack hands-free</span>
                  )}
                </div>
              </div>
            </div>

            {isRecording && (
              <div className="motion-meter-container">
                <span>Motion Detector:</span>
                <div className="motion-meter-bar">
                  <div className="motion-meter-fill" style={{ width: `${motionLevel}%` }} />
                </div>
                <span>{isMotionActive ? "Item Dropping…" : "Waiting for item drop"}</span>
              </div>
            )}
          </div>

          <div className="session-panel">
            <div className="session-header">
              <h3 style={{ margin: 0 }}>Packed Items ({sessionItems.length})</h3>
              {sessionItems.length > 0 && (
                <button className="icon-btn" onClick={() => setSessionItems([])}>
                  Clear
                </button>
              )}
            </div>

            <div className="session-items-list">
              {sessionItems.length === 0 ? (
                <div style={{ textAlign: "center", padding: "30px 10px", color: "#94a3b8" }}>
                  <div style={{ fontSize: "36px", marginBottom: "8px" }}>📦</div>
                  <p style={{ margin: 0, fontSize: "13px" }}>
                    No items recorded yet. Turn on <b>Start Recording Items</b> and drop items into camera view!
                  </p>
                </div>
              ) : (
                sessionItems.map((item) => (
                  <div key={item.id} className="session-item-card">
                    <img src={item.photo_url} alt={item.name} />
                    <div className="session-item-info">
                      <strong>{item.name}</strong>
                      <small>Auto-captured {item.time}</small>
                    </div>
                    <button className="icon-btn" onClick={() => setSessionItems(prev => prev.filter(i => i.id !== item.id))}>
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="generate-qr-section">
              {generatedQr && generatedBox ? (
                <div className="qr-result-box">
                  <span className="pill" style={{ background: "#dcfce7", color: "#166534", marginBottom: "8px" }}>
                    ✓ Box Packed & QR Ready!
                  </span>
                  <h4 style={{ margin: "6px 0 2px" }}>{generatedBox.name}</h4>
                  <p style={{ margin: "0 0 10px", fontSize: "12px", color: "#64748b" }}>
                    {sessionItems.length} items packed inside
                  </p>

                  <img src={generatedQr} alt="Box QR Code" />

                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
                    <a className="btn primary full" href={generatedQr} download={`${generatedBox.code}-QR.png`}>
                      📥 Download Box QR Code
                    </a>
                  </div>
                </div>
              ) : (
                <button
                  className="btn cta-generate-btn full"
                  disabled={isSavingAll || sessionItems.length === 0}
                  onClick={handleFinalGenerateQR}
                >
                  {isSavingAll ? "⏳ Saving & Generating QR…" : "🏷️ 3. Finish & Generate Box QR Code"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function BoxEditor({ box, onClose, onLaunchCamera }) {
  const [items, setItems] = useState([]);
  const [name, setName] = useState(box.name);
  const [description, setDescription] = useState(box.description || "");
  const [newItem, setNewItem] = useState("");
  const [photo, setPhoto] = useState(null);
  const [qr, setQr] = useState("");
  const fileRef = useRef();

  const publicBase = getPublicAppUrl();
  const publicUrl = `${publicBase}/?box=${encodeURIComponent(box.id)}`;

  const loadItems = async () => {
    const sb = await getSupabase();
    if (sb) {
      const { data, error } = await sb.from("box_items").select("*").eq("box_id", box.id).order("created_at");
      if (!error) setItems(data || []);
    } else {
      setItems(JSON.parse(localStorage.getItem(`packsight_items_${box.id}`) || "[]"));
    }
  };

  useEffect(() => {
    loadItems();
  }, [box.id]);

  const saveBox = async () => {
    const sb = await getSupabase();
    if (sb) {
      await sb.from("boxes").update({ name, description }).eq("id", box.id);
    } else {
      const key = `packsight_boxes_${box.move_id || 'demo'}`;
      const boxes = JSON.parse(localStorage.getItem(key) || "[]");
      localStorage.setItem(
        key,
        JSON.stringify(boxes.map(b => (b.id === box.id ? { ...b, name, description } : b)))
      );
    }
  };

  const addItem = async () => {
    if (!newItem.trim()) return;
    const item = {
      id: uid(),
      box_id: box.id,
      name: newItem.trim(),
      notes: "",
      created_at: new Date().toISOString(),
      photo_url: photo
    };
    const sb = await getSupabase();
    try {
      if (sb) {
        let photoUrl = null;
        if (photo) {
          const blob = await fetch(photo).then(r => r.blob());
          const path = `${box.id}/${uid()}.jpg`;
          const { error: uploadError } = await sb.storage
            .from("box-item-photos")
            .upload(path, blob, { contentType: blob.type || "image/jpeg" });
          if (!uploadError) {
            const { data } = sb.storage.from("box-item-photos").getPublicUrl(path);
            photoUrl = data.publicUrl;
          }
        }
        const { data, error } = await sb.from("box_items").insert({
          id: item.id,
          box_id: item.box_id,
          name: item.name,
          notes: "",
          photo_url: photoUrl
        }).select().single();
        if (error) throw error;
        setItems([...items, data]);
      } else {
        const next = [...items, item];
        localStorage.setItem(`packsight_items_${box.id}`, JSON.stringify(next));
        setItems(next);
      }
      setNewItem("");
      setPhoto(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      alert(e.message);
    }
  };

  const removeItem = async (item) => {
    const sb = await getSupabase();
    if (sb) await sb.from("box_items").delete().eq("id", item.id);
    const next = items.filter(i => i.id !== item.id);
    if (!sb) localStorage.setItem(`packsight_items_${box.id}`, JSON.stringify(next));
    setItems(next);
  };

  const makeQr = async () => setQr(await QRCode.toDataURL(publicUrl, { width: 360, margin: 2 }));

  return (
    <div className="modal-backdrop">
      <div className="modal large">
        <div className="modal-header">
          <div>
            <span className="pill">{box.code}</span>
            <h2>{name}</h2>
          </div>
          <button className="close" onClick={onClose}>×</button>
        </div>
        <div className="editor-grid">
          <section>
            <label>
              Box Name
              <input value={name} onChange={e => setName(e.target.value)} onBlur={saveBox} />
            </label>
            <label>
              Description / Notes
              <textarea value={description} onChange={e => setDescription(e.target.value)} onBlur={saveBox} />
            </label>

            <div className="add-item">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                <h3 style={{ margin: 0 }}>Add packed item</h3>
                <button className="btn cta-record-btn" onClick={onLaunchCamera} style={{ fontSize: "12px", padding: "6px 12px" }}>
                  🔴 Hands-Free Recording
                </button>
              </div>

              <div className="add-row">
                <input
                  value={newItem}
                  onChange={e => setNewItem(e.target.value)}
                  placeholder="e.g. Winter jackets, DSLR Camera"
                  onKeyDown={e => e.key === "Enter" && addItem()}
                />
                <label className="photo-btn" title="Choose photo file">
                  📷
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setPhoto(await fileToDataUrl(f));
                    }}
                  />
                </label>
                <button className="btn primary" onClick={addItem}>
                  Add
                </button>
              </div>
              {photo && <img className="preview" src={photo} alt="Selected item" />}
            </div>

            <div className="items-list">
              <div className="section-heading">
                <h3>Inventory</h3>
                <span>{items.length} items</span>
              </div>
              {items.length === 0 ? (
                <p className="muted">Nothing added yet. Use Hands-Free Recording or manual entry above.</p>
              ) : (
                items.map(item => (
                  <div className="item-row" key={item.id}>
                    {item.photo_url ? (
                      <img src={item.photo_url} alt="" />
                    ) : (
                      <div className="thumb">📦</div>
                    )}
                    <div>
                      <strong>{item.name}</strong>
                      <small>{item.notes || "Packed item"}</small>
                    </div>
                    <button className="icon-btn" onClick={() => removeItem(item)}>
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <aside className="qr-panel">
            <h3>Box QR Label</h3>
            <p>Print this QR and stick it on the box. Anyone scanning it opens this full box inventory.</p>
            <div className="qr-frame">
              {qr ? <img src={qr} alt="QR code" /> : <div className="qr-placeholder">QR</div>}
            </div>
            <button className="btn primary full" onClick={makeQr}>
              Generate Box QR
            </button>
            {qr && (
              <a className="btn secondary full center" href={qr} download={`${box.code}-qr.png`}>
                Save QR image
              </a>
            )}
            <div className="url-box">
              <small>Public URL</small>
              <code>{publicUrl}</code>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function PublicBox({ boxId, highlightItemId }) {
  const [box, setBox] = useState(null);
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const sb = await getSupabase();
        if (!sb) {
          const moves = JSON.parse(localStorage.getItem("packsight_demo_moves") || "[]");
          let found = null;
          for (const m of moves) {
            const bxs = JSON.parse(localStorage.getItem(`packsight_boxes_${m.id}`) || "[]");
            found = bxs.find(b => b.id === boxId);
            if (found) break;
          }
          if (!found) {
            const demoBoxes = JSON.parse(localStorage.getItem("packsight_demo_boxes") || "[]");
            found = demoBoxes.find(b => b.id === boxId);
          }
          if (!found) throw new Error("This box is not available in local demo mode.");
          setBox(found);
          setItems(JSON.parse(localStorage.getItem(`packsight_items_${boxId}`) || "[]"));
          return;
        }
        const { data: b, error: be } = await sb.from("boxes").select("*").eq("id", boxId).single();
        if (be) throw be;
        const { data: its, error: ie } = await sb.from("box_items").select("*").eq("box_id", boxId).order("created_at");
        if (ie) throw ie;
        setBox(b);
        setItems(its || []);
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [boxId]);

  if (error)
    return (
      <PublicLayout>
        <div className="public-error">
          <h1>Box not found</h1>
          <p>{error}</p>
        </div>
      </PublicLayout>
    );
  if (!box)
    return (
      <PublicLayout>
        <div className="loading">Loading box inventory…</div>
      </PublicLayout>
    );

  return (
    <PublicLayout>
      <div className="public-card">
        <div className="public-head">
          <span className="pill" style={{ background: "rgba(255,255,255,0.2)", color: "#fff" }}>
            {box.code}
          </span>
          <h1>{box.name}</h1>
          <p>{box.description || "Packed inventory"}</p>
        </div>
        <div className="inventory-count">
          <strong>{items.length}</strong> items in this box
        </div>
        <div className="public-items">
          {items.length === 0 ? (
            <p className="muted">No items have been added to this box.</p>
          ) : (
            items.map(item => {
              const isHighlighted = highlightItemId && item.id === highlightItemId;
              return (
                <article className={`public-item ${isHighlighted ? "highlighted" : ""}`} key={item.id}>
                  {item.photo_url ? (
                    <img src={item.photo_url} alt={item.name} />
                  ) : (
                    <div className="large-thumb">📦</div>
                  )}
                  <div>
                    <h3>
                      {item.name} {isHighlighted && <span className="pill" style={{ background: "#2563eb", color: "#fff" }}>Scanned Item</span>}
                    </h3>
                    <p>{item.notes || "Packed item"}</p>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </PublicLayout>
  );
}

function PublicLayout({ children }) {
  return (
    <div className="public-shell">
      <header className="public-nav">
        <div className="brand">📦 PackSight</div>
        <span>Box Inventory Public View</span>
      </header>
      <main className="public-container">{children}</main>
    </div>
  );
}

function CloudSetup({ onClose, onSaved }) {
  const [url, setUrl] = useState(localStorage.getItem(SUPABASE_URL_KEY) || "");
  const [key, setKey] = useState(localStorage.getItem(SUPABASE_KEY) || "");
  const [publicUrl, setPublicUrl] = useState(getPublicAppUrl());

  const save = () => {
    localStorage.setItem(SUPABASE_URL_KEY, url.trim());
    localStorage.setItem(SUPABASE_KEY, key.trim());
    localStorage.setItem(PUBLIC_URL_KEY, publicUrl.trim().replace(/\/$/, ""));
    onSaved();
  };

  return (
    <div className="modal-backdrop">
      <div className="modal setup">
        <div className="modal-header">
          <div>
            <span className="eyebrow">CONFIGURATION</span>
            <h2>Cloud setup</h2>
          </div>
          <button className="close" onClick={onClose}>×</button>
        </div>
        <p>Paste your Supabase project URL and anon key. If left blank, PackSight runs in local demo mode.</p>
        <label>
          Supabase project URL
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://your-project.supabase.co" />
        </label>
        <label>
          Supabase anon key
          <input value={key} onChange={e => setKey(e.target.value)} placeholder="eyJ..." />
        </label>
        <label>
          Public app URL for QR
          <input value={publicUrl} onChange={e => setPublicUrl(e.target.value)} placeholder="https://packsight.yourdomain.com" />
        </label>
        <div className="setup-note">
          <b>Important:</b> the QR code points to your public URL so anyone scanning can view the inventory.
        </div>
        <div className="modal-actions">
          <button className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            Save cloud setup
          </button>
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
