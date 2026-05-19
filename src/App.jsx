console.log("URL:", import.meta.env.VITE_SUPABASE_URL)
console.log("KEY:", import.meta.env.VITE_SUPABASE_ANON_KEY)
import { createContext, useContext, useState, useMemo, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";

// ─── SUPABASE ─────────────────────────────────────────────────────
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// ─── CONSTANTES (solo catálogos, sin datos) ───────────────────────
const niveles       = ["Principiante", "Intermedio", "Avanzado"];
const objetivos     = ["Perder peso", "Ganar músculo", "Mejorar resistencia", "Mantenimiento", "Tonificar", "Aumentar flexibilidad"];
const tiposEjercicio = ["Cardio", "Fuerza", "HIIT", "Yoga", "Natación", "Ciclismo", "Pilates", "Crossfit"];
const planes        = ["Free", "Pro", "Elite"];

// ─── HELPERS ──────────────────────────────────────────────────────
const imcColor  = (v) => v < 18.5 ? "#00ccff" : v < 25 ? "#00ffaa" : v < 30 ? "#ffcc00" : "#ff5555";
const imcLabel  = (v) => v < 18.5 ? "Bajo peso" : v < 25 ? "Normal" : v < 30 ? "Sobrepeso" : "Obesidad";
const planColor = (p) => p === "Elite" ? "#ffcc00" : p === "Pro" ? "#00ccff" : "#4a6a4a";
const avg       = (arr, key) => arr.length ? (arr.reduce((s, u) => s + (parseFloat(u[key]) || 0), 0) / arr.length).toFixed(1) : "0";

function diasDesde(fecha) {
  if (!fecha) return 0;
  return Math.floor((new Date() - new Date(fecha)) / (1000 * 60 * 60 * 24));
}

function sparkline(data, color = "#00ffaa") {
  if (!data || !data.length) return "";
  const w = 96, h = 24, max = Math.max(...data, 1);
  const bw = Math.floor(w / data.length) - 1;
  const bars = data.map((v, i) => {
    const bh = Math.max(2, Math.round((v / max) * h));
    return `<rect x="${i * (bw + 1)}" y="${h - bh}" width="${bw}" height="${bh}" rx="1" fill="${color}" opacity="0.85"/>`;
  }).join("");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bars}</svg>`;
}

// ─── CONTEXT ──────────────────────────────────────────────────────
const Ctx = createContext(null);

function AppProvider({ children }) {
  const [users, setUsers]                   = useState([]);
  const [historial, setHistorial]           = useState([]);
  const [sparkMap, setSparkMap]             = useState({});
  const [kpis, setKpis]                     = useState(null);
  const [selectedUser, setSelectedUser]     = useState(null);
  const [notifications, setNotifications]   = useState([]);
  const [loading, setLoading]               = useState(true);

  // ── Carga inicial ──────────────────────────────────────────────
  useEffect(() => {
    Promise.all([loadUsers(), loadHistorial(), loadKpis()])
      .finally(() => setLoading(false));
  }, []);

  async function loadUsers() {
    const { data, error } = await supabase
      .from("v_users_summary")
      .select("*")
      .order("nombre");
    if (error) { console.error("Error cargando usuarios:", error); return; }

    // Cargar sparklines
    const { data: spark } = await supabase
      .from("v_sparkline")
      .select("user_id, spark_data");
    const map = {};
    (spark || []).forEach(s => { map[s.user_id] = s.spark_data; });
    setSparkMap(map);

    setUsers(data || []);
  }

  async function loadHistorial() {
    const { data, error } = await supabase
      .from("exercise_sessions")
      .select("id, fecha, tipo, duracion, calorias, users(id, nombre, avatar, nivel)")
      .order("fecha", { ascending: false })
      .limit(300);
    if (error) { console.error("Error cargando historial:", error); return; }

    // Aplanar el join
    const flat = (data || []).map(h => ({
      id:       h.id,
      userId:   h.users?.id,
      userName: h.users?.nombre,
      avatar:   h.users?.avatar,
      nivel:    h.users?.nivel,
      fecha:    h.fecha,
      tipo:     h.tipo,
      duracion: h.duracion,
      calorias: h.calorias,
    }));
    setHistorial(flat);
  }

  async function loadKpis() {
    const { data } = await supabase
      .from("v_dashboard_kpis")
      .select("*")
      .single();
    setKpis(data || null);
  }

  // ── Acciones ───────────────────────────────────────────────────
  const toggleActivo = async (id) => {
    const u = users.find(u => u.id === id);
    const { error } = await supabase
      .from("users")
      .update({ activo: !u.activo })
      .eq("id", id);
    if (error) { addNotif("Error al actualizar usuario", "err"); return; }
    await loadUsers();
    addNotif(u.activo ? `${u.nombre} desactivado` : `${u.nombre} reactivado`, u.activo ? "warn" : "ok");
  };

  const updateUser = async (id, changes) => {
    const { error } = await supabase
      .from("users")
      .update(changes)
      .eq("id", id);
    if (error) { addNotif("Error al guardar cambios", "err"); return; }
    await loadUsers();
    // Actualizar selectedUser si está abierto
    setSelectedUser(prev => prev?.id === id ? { ...prev, ...changes } : prev);
  };

  const addNotif = (msg, type = "ok") => {
    const id = Date.now();
    setNotifications(n => [...n, { id, msg, type }]);
    setTimeout(() => setNotifications(n => n.filter(x => x.id !== id)), 3500);
  };

  const exportCSV = (data) => {
    const headers = ["ID","Nombre","Nivel","Plan","Género","Edad","Peso","Altura","IMC","Grasa%","Sesiones","KcalQuemadas","MinActivos","Objetivo","Activo","UltimaConexion","FechaRegistro"];
    const rows = data.map(u => [
      u.id, u.nombre, u.nivel, u.plan, u.genero, u.edad, u.peso, u.altura,
      u.imc, u.grasa_corporal, u.sesiones, u.calorias_quemadas, u.minutos_activos,
      u.objetivo, u.activo ? "Sí" : "No", u.ultima_conexion, u.fecha_registro
    ]);
    const csv  = [headers, ...rows].map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = "usuarios_fitness.csv"; a.click();
    URL.revokeObjectURL(url);
    addNotif("CSV exportado correctamente", "ok");
  };

  return (
    <Ctx.Provider value={{
      users, historial, sparkMap, kpis, loading,
      selectedUser, setSelectedUser,
      toggleActivo, updateUser, exportCSV, addNotif, notifications,
      reload: loadUsers,
    }}>
      {children}
    </Ctx.Provider>
  );
}

// ─── COMPONENTES BASE ─────────────────────────────────────────────
function Card({ children, style }) {
  return (
    <div style={{ background: "#0d1a10", border: "1px solid #1a2e1a", borderRadius: 8, padding: 20, ...style }}>
      {children}
    </div>
  );
}

function KPICard({ val, lbl, sub, color = "#00ffaa", trend }) {
  return (
    <div style={{ background: "#0d1a10", border: "1px solid #1a2e1a", borderRadius: 8, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ fontSize: 28, fontWeight: 700, color, letterSpacing: -1 }}>{val ?? "—"}</div>
      <div style={{ fontSize: 10, color: "#4a7a4a", letterSpacing: 2, textTransform: "uppercase" }}>{lbl}</div>
      {sub  && <div style={{ fontSize: 11, color: "#6a8a6a", marginTop: 2 }}>{sub}</div>}
      {trend !== undefined && (
        <div style={{ fontSize: 11, color: trend >= 0 ? "#00ffaa" : "#ff5555", marginTop: 2 }}>
          {trend >= 0 ? "▲" : "▼"} {Math.abs(trend)}% vs. mes anterior
        </div>
      )}
    </div>
  );
}

function Tag({ children, color = "#00ffaa" }) {
  return (
    <span style={{ fontSize: 9, letterSpacing: 1.5, textTransform: "uppercase", padding: "3px 8px", borderRadius: 3, background: color + "18", color, border: `1px solid ${color}30` }}>
      {children}
    </span>
  );
}

function SectionTitle({ children }) {
  return (
    <div style={{ fontSize: 11, letterSpacing: 3, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 20, paddingBottom: 10, borderBottom: "1px solid #1a2e1a" }}>
      {children}
    </div>
  );
}

function BarRow({ label, val, max, color = "#00ffaa", count }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
      <span style={{ fontSize: 11, color: "#7a9a7a", minWidth: 110 }}>{label}</span>
      <div style={{ flex: 1, height: 6, background: "#1a2e1a", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ width: `${max ? (val / max) * 100 : 0}%`, height: "100%", background: color, borderRadius: 3, transition: "width 0.4s" }} />
      </div>
      <span style={{ fontSize: 11, color, fontFamily: "monospace", minWidth: 24, textAlign: "right" }}>{count ?? val}</span>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div style={{ minHeight: "100vh", background: "#080d0f", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
      <div style={{ fontSize: 18, fontWeight: 700, color: "#00ffaa", letterSpacing: 3, fontFamily: "monospace" }}>FITNESS/PISTA</div>
      <div style={{ fontSize: 11, color: "#2a6a2a", letterSpacing: 2, fontFamily: "monospace" }}>CARGANDO DATOS...</div>
      <div style={{ width: 200, height: 2, background: "#1a2e1a", borderRadius: 1, overflow: "hidden" }}>
        <div style={{ height: "100%", background: "#00ffaa", borderRadius: 1, animation: "loadBar 1.5s ease-in-out infinite" }} />
      </div>
    </div>
  );
}

// ─── NOTIFICACIONES ───────────────────────────────────────────────
function Toasts() {
  const { notifications } = useContext(Ctx);
  return (
    <div style={{ position: "fixed", top: 72, right: 20, zIndex: 999, display: "flex", flexDirection: "column", gap: 8 }}>
      {notifications.map(n => (
        <div key={n.id} style={{
          background: n.type === "ok" ? "#0d2010" : n.type === "warn" ? "#201a08" : "#200d0d",
          border: `1px solid ${n.type === "ok" ? "#00ffaa40" : n.type === "warn" ? "#ffcc0040" : "#ff555540"}`,
          color: n.type === "ok" ? "#00ffaa" : n.type === "warn" ? "#ffcc00" : "#ff8888",
          padding: "10px 16px", borderRadius: 6, fontSize: 12, letterSpacing: 1,
          animation: "slideIn 0.2s ease",
        }}>
          {n.type === "ok" ? "✓" : n.type === "warn" ? "⚠" : "✕"} {n.msg}
        </div>
      ))}
    </div>
  );
}

// ─── MODAL DETALLE USUARIO ────────────────────────────────────────
function UserModal() {
  const { selectedUser, setSelectedUser, toggleActivo, updateUser, historial, sparkMap } = useContext(Ctx);
  const [editNotas, setEditNotas] = useState(false);
  const [notas, setNotas]         = useState("");

  useEffect(() => {
    if (selectedUser) setNotas(selectedUser.notas_admin || "");
  }, [selectedUser]);

  if (!selectedUser) return null;
  const u            = selectedUser;
  const userHistorial = historial.filter(h => h.userId === u.id).slice(0, 4);
  const dias         = diasDesde(u.ultima_conexion);
  const spark        = sparkMap[u.id] || [];

  const saveNotas = async () => {
    await updateUser(u.id, { notas_admin: notas });
    setEditNotas(false);
  };

  return (
    <div onClick={() => setSelectedUser(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#0a120c", border: "1px solid #1a3a1a", borderRadius: 10, width: "100%", maxWidth: 720, maxHeight: "88vh", overflowY: "auto", padding: 28 }}>

        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <div style={{ width: 52, height: 52, borderRadius: "50%", background: "#162416", border: "2px solid #00ffaa30", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
              {u.avatar}
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "#fff", letterSpacing: 2, textTransform: "uppercase" }}>{u.nombre}</div>
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                <Tag color={planColor(u.plan)}>{u.plan}</Tag>
                <Tag color="#ffcc00">{u.nivel}</Tag>
                <Tag color={u.activo ? "#00ffaa" : "#ff5555"}>{u.activo ? "Activo" : "Inactivo"}</Tag>
                {u.reportado && <Tag color="#ff8800">Reportado</Tag>}
              </div>
            </div>
          </div>
          <button onClick={() => setSelectedUser(null)} style={{ background: "none", border: "1px solid #1a3a1a", color: "#4a7a4a", width: 32, height: 32, borderRadius: 4, cursor: "pointer", fontSize: 14 }}>✕</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          {/* Datos personales */}
          <div>
            <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 10 }}>Datos personales</div>
            {[
              ["Edad",    `${u.edad} años`],
              ["Género",  u.genero],
              ["Peso",    `${u.peso} kg`],
              ["Altura",  `${u.altura} cm`],
              ["IMC",     <span style={{ color: imcColor(u.imc) }}>{u.imc} — {imcLabel(u.imc)}</span>],
              ["% Grasa", <span style={{ color: "#00ccff" }}>{u.grasa_corporal}%</span>],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid #1a2e1a" }}>
                <span style={{ fontSize: 11, color: "#5a7a5a" }}>{k}</span>
                <span style={{ fontSize: 12, color: "#c8d8c0", fontFamily: "monospace" }}>{v}</span>
              </div>
            ))}
          </div>

          {/* Cuenta y actividad */}
          <div>
            <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 10 }}>Cuenta y actividad</div>
            {[
              ["Plan",            <Tag color={planColor(u.plan)}>{u.plan}</Tag>],
              ["Objetivo",        u.objetivo],
              ["Sesiones",        u.sesiones],
              ["Kcal quemadas",   (u.calorias_quemadas || 0).toLocaleString()],
              ["Minutos activos", u.minutos_activos],
              ["Registrado",      u.fecha_registro],
              ["Última conexión", <span style={{ color: dias > 14 ? "#ff8888" : "#00ffaa" }}>{u.ultima_conexion} ({dias}d)</span>],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid #1a2e1a" }}>
                <span style={{ fontSize: 11, color: "#5a7a5a" }}>{k}</span>
                <span style={{ fontSize: 12, color: "#c8d8c0", fontFamily: "monospace" }}>{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Sparkline */}
        {spark.length > 0 && (
          <div style={{ marginTop: 18, padding: 14, background: "#0d1a10", borderRadius: 6, border: "1px solid #1a2e1a" }}>
            <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 8 }}>Actividad últimas 12 semanas</div>
            <div dangerouslySetInnerHTML={{ __html: sparkline(spark, "#00ffaa") }} />
          </div>
        )}

        {/* Historial reciente */}
        {userHistorial.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 10 }}>Últimas sesiones</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>
              {userHistorial.map(h => (
                <div key={h.id} style={{ background: "#162416", borderRadius: 5, padding: 10, border: "1px solid #1a2e1a" }}>
                  <div style={{ fontSize: 10, color: "#5a8a5a" }}>{h.fecha}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#fff", marginTop: 4 }}>{h.tipo}</div>
                  <div style={{ fontSize: 10, color: "#00ffaa", marginTop: 2 }}>{h.calorias} kcal · {h.duracion}min</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Notas admin */}
        <div style={{ marginTop: 18, padding: 14, background: "#0d1a10", borderRadius: 6, border: "1px solid #1a2e1a" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase" }}>Notas del administrador</div>
            {!editNotas
              ? <button onClick={() => setEditNotas(true)} style={{ fontSize: 10, background: "none", border: "1px solid #1a3a1a", color: "#4a7a4a", padding: "3px 10px", borderRadius: 3, cursor: "pointer" }}>Editar</button>
              : <button onClick={saveNotas} style={{ fontSize: 10, background: "#00ffaa22", border: "1px solid #00ffaa40", color: "#00ffaa", padding: "3px 10px", borderRadius: 3, cursor: "pointer" }}>Guardar</button>
            }
          </div>
          {editNotas
            ? <textarea value={notas} onChange={e => setNotas(e.target.value)}
                style={{ width: "100%", minHeight: 70, background: "#162416", border: "1px solid #1a3a1a", borderRadius: 4, color: "#c8d8c0", fontSize: 12, padding: 8, resize: "vertical", fontFamily: "monospace", boxSizing: "border-box" }} />
            : <div style={{ fontSize: 12, color: notas ? "#c8d8c0" : "#3a5a3a", minHeight: 36 }}>{notas || "Sin notas aún."}</div>
          }
        </div>

        {/* Acciones */}
        <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
          <button onClick={() => toggleActivo(u.id)} style={{
            padding: "9px 18px", borderRadius: 5, fontSize: 11, letterSpacing: 1, cursor: "pointer",
            background: u.activo ? "#200d0d" : "#0d2010",
            border: `1px solid ${u.activo ? "#ff555540" : "#00ffaa40"}`,
            color: u.activo ? "#ff8888" : "#00ffaa",
          }}>
            {u.activo ? "⊘ Desactivar cuenta" : "✓ Reactivar cuenta"}
          </button>
          <button onClick={() => updateUser(u.id, { reportado: !u.reportado })} style={{
            padding: "9px 18px", borderRadius: 5, fontSize: 11, letterSpacing: 1, cursor: "pointer",
            background: u.reportado ? "#201a08" : "#0d1a10",
            border: `1px solid ${u.reportado ? "#ffcc0040" : "#1a2e1a"}`,
            color: u.reportado ? "#ffcc00" : "#4a7a4a",
          }}>
            {u.reportado ? "⚠ Marcado como reportado" : "⚑ Marcar como reportado"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── TAB: DASHBOARD ───────────────────────────────────────────────
function TabDashboard() {
  const { users, historial, kpis } = useContext(Ctx);

  const hoy          = new Date().toISOString().split("T")[0];
  const sesionesHoy  = historial.filter(h => h.fecha === hoy).length;
  const ultimasSesiones = historial.slice(0, 6);

  const tipoCount = tiposEjercicio.map(t => ({
    t, n: historial.filter(h => h.tipo === t).length,
  })).sort((a, b) => b.n - a.n);
  const maxTipo = tipoCount[0]?.n || 1;

  return (
    <div>
      <SectionTitle>Dashboard — Vista general</SectionTitle>

      {/* KPIs principales */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 20 }}>
        <KPICard val={kpis?.total_usuarios}    lbl="Usuarios totales"   sub={`${kpis?.nuevos_30d ?? 0} nuevos (30d)`} trend={8} />
        <KPICard val={kpis?.usuarios_activos}  lbl="Usuarios activos"   sub={kpis ? `${((kpis.usuarios_activos / kpis.total_usuarios) * 100).toFixed(0)}% del total` : ""} color="#00ffaa" />
        <KPICard val={(kpis?.plan_elite ?? 0) + (kpis?.plan_pro ?? 0)} lbl="Suscriptores pago" sub={`${kpis?.plan_elite ?? 0} Elite · ${kpis?.plan_pro ?? 0} Pro`} color="#ffcc00" />
        <KPICard val={sesionesHoy}             lbl="Sesiones hoy"       sub="En toda la plataforma" color="#00ccff" />
      </div>

      {/* Alertas */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20 }}>
        {[
          { n: kpis?.inactivos_14d, lbl: "Inactivos +14 días",   color: "#ffcc00", icon: "⚠", desc: "Sin conexión en 2 semanas" },
          { n: kpis?.imc_critico,   lbl: "IMC crítico",           color: "#ff5555", icon: "⚕", desc: "Obesidad o bajo peso" },
          { n: kpis?.reportados,    lbl: "Usuarios reportados",   color: "#ff8800", icon: "⚑", desc: "Requieren revisión" },
        ].map(a => (
          <div key={a.lbl} style={{ background: a.color + "10", border: `1px solid ${a.color}30`, borderRadius: 8, padding: "14px 18px", display: "flex", gap: 14, alignItems: "center" }}>
            <div style={{ fontSize: 24 }}>{a.icon}</div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, color: a.color }}>{a.n ?? "—"}</div>
              <div style={{ fontSize: 10, letterSpacing: 1.5, color: a.color, textTransform: "uppercase" }}>{a.lbl}</div>
              <div style={{ fontSize: 10, color: "#5a7a5a", marginTop: 2 }}>{a.desc}</div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        {/* Actividad reciente */}
        <Card>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 14 }}>Sesiones más recientes</div>
          {ultimasSesiones.length === 0 && <div style={{ fontSize: 11, color: "#3a5a3a", textAlign: "center", padding: 20 }}>Sin sesiones registradas</div>}
          {ultimasSesiones.map(h => (
            <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid #1a2e1a" }}>
              <span style={{ fontSize: 18 }}>{h.avatar}</span>
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#fff", textTransform: "capitalize" }}>{h.userName}</span>
                <span style={{ fontSize: 10, color: "#5a7a5a", marginLeft: 8 }}>{h.tipo}</span>
              </div>
              <span style={{ fontSize: 10, color: "#00ffaa", fontFamily: "monospace" }}>{h.calorias} kcal</span>
              <span style={{ fontSize: 10, color: "#4a7a4a", fontFamily: "monospace", minWidth: 80, textAlign: "right" }}>{h.fecha}</span>
            </div>
          ))}
        </Card>

        {/* Tipos de ejercicio */}
        <Card>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 14 }}>Tipos de ejercicio más populares</div>
          {tipoCount.map((t, i) => (
            <BarRow key={t.t} label={t.t} val={t.n} max={maxTipo} color={i === 0 ? "#00ffaa" : i < 3 ? "#00ccff" : "#2a5a2a"} count={t.n} />
          ))}
        </Card>
      </div>

      {/* Distribución de planes */}
      <Card>
        <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 16 }}>Distribución de planes de suscripción</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
          {[
            { p: "Free",  n: kpis?.plan_free  ?? 0 },
            { p: "Pro",   n: kpis?.plan_pro   ?? 0 },
            { p: "Elite", n: kpis?.plan_elite ?? 0 },
          ].map(({ p, n }) => {
            const total = kpis?.total_usuarios || 1;
            return (
              <div key={p} style={{ background: "#162416", border: `1px solid ${planColor(p)}30`, borderRadius: 6, padding: 16, textAlign: "center" }}>
                <div style={{ fontSize: 30, fontWeight: 700, color: planColor(p), marginBottom: 4 }}>{n}</div>
                <div style={{ fontSize: 12, color: planColor(p) }}>{p}</div>
                <div style={{ fontSize: 10, color: "#5a7a5a", marginTop: 4 }}>{((n / total) * 100).toFixed(0)}% del total</div>
                <div style={{ marginTop: 8, height: 4, background: "#1a2e1a", borderRadius: 2 }}>
                  <div style={{ width: `${(n / total) * 100}%`, height: "100%", background: planColor(p), borderRadius: 2 }} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ─── TAB: USUARIOS ────────────────────────────────────────────────
function TabUsuarios() {
  const { users, setSelectedUser, toggleActivo, exportCSV, sparkMap } = useContext(Ctx);
  const [view,         setView]         = useState("table");
  const [search,       setSearch]       = useState("");
  const [filterNivel,  setFilterNivel]  = useState("todos");
  const [filterPlan,   setFilterPlan]   = useState("todos");
  const [filterGenero, setFilterGenero] = useState("todos");
  const [filterImc,    setFilterImc]    = useState("todos");
  const [filterEstado, setFilterEstado] = useState("todos");
  const [sortKey,      setSortKey]      = useState("nombre");
  const [sortDir,      setSortDir]      = useState("asc");

  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };

  const filtered = useMemo(() => {
    return users
      .filter(u => u.nombre.toLowerCase().includes(search.toLowerCase()))
      .filter(u => filterNivel  === "todos" || u.nivel   === filterNivel)
      .filter(u => filterPlan   === "todos" || u.plan    === filterPlan)
      .filter(u => filterGenero === "todos" || u.genero  === filterGenero)
      .filter(u => {
        if (filterEstado === "todos")     return true;
        if (filterEstado === "activo")    return u.activo;
        if (filterEstado === "inactivo")  return !u.activo;
        if (filterEstado === "reportado") return u.reportado;
        return true;
      })
      .filter(u => {
        if (filterImc === "todos")  return true;
        if (filterImc === "bajo")   return u.imc < 18.5;
        if (filterImc === "normal") return u.imc >= 18.5 && u.imc < 25;
        if (filterImc === "sobre")  return u.imc >= 25   && u.imc < 30;
        if (filterImc === "obeso")  return u.imc >= 30;
        return true;
      })
      .sort((a, b) => {
        const va = a[sortKey], vb = b[sortKey];
        const cmp = typeof va === "string" ? va.localeCompare(vb) : va - vb;
        return sortDir === "asc" ? cmp : -cmp;
      });
  }, [users, search, filterNivel, filterPlan, filterGenero, filterImc, filterEstado, sortKey, sortDir]);

  const inputStyle = { background: "#162416", border: "1px solid #1a2e1a", borderRadius: 4, color: "#c8d8c0", padding: "7px 12px", fontSize: 11, fontFamily: "monospace", outline: "none" };

  const Th = ({ label, k }) => (
    <th onClick={() => handleSort(k)} style={{ cursor: "pointer", padding: "10px 14px", fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", textAlign: "left", borderBottom: "1px solid #1a2e1a", whiteSpace: "nowrap", userSelect: "none" }}>
      {label} <span style={{ color: sortKey === k ? "#00ffaa" : "#2a4a2a" }}>{sortKey === k ? (sortDir === "asc" ? "▲" : "▼") : "↕"}</span>
    </th>
  );

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <SectionTitle>Gestión de usuarios</SectionTitle>
        <button onClick={() => exportCSV(filtered)} style={{ ...inputStyle, cursor: "pointer", background: "#0d2010", border: "1px solid #00ffaa40", color: "#00ffaa", padding: "7px 14px" }}>
          ↓ Exportar CSV ({filtered.length})
        </button>
      </div>

      {/* Filtros */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16, alignItems: "flex-end" }}>
        <div>
          <div style={{ fontSize: 9, color: "#4a7a4a", letterSpacing: 2, textTransform: "uppercase", marginBottom: 5 }}>Buscar</div>
          <input style={{ ...inputStyle, width: 200 }} placeholder="🔍 Nombre..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {[
          { lbl: "Nivel",  val: filterNivel,  set: setFilterNivel,  opts: [["todos","Todos"], ...niveles.map(n => [n,n])] },
          { lbl: "Plan",   val: filterPlan,   set: setFilterPlan,   opts: [["todos","Todos"], ...planes.map(p => [p,p])] },
          { lbl: "Género", val: filterGenero, set: setFilterGenero, opts: [["todos","Todos"],["Masculino","Masc."],["Femenino","Fem."]] },
          { lbl: "Estado", val: filterEstado, set: setFilterEstado, opts: [["todos","Todos"],["activo","Activos"],["inactivo","Inactivos"],["reportado","Reportados"]] },
          { lbl: "IMC",    val: filterImc,    set: setFilterImc,    opts: [["todos","Todos"],["bajo","Bajo (<18.5)"],["normal","Normal"],["sobre","Sobrepeso"],["obeso","Obesidad"]] },
        ].map(({ lbl, val, set, opts }) => (
          <div key={lbl}>
            <div style={{ fontSize: 9, color: "#4a7a4a", letterSpacing: 2, textTransform: "uppercase", marginBottom: 5 }}>{lbl}</div>
            <select style={{ ...inputStyle, cursor: "pointer" }} value={val} onChange={e => set(e.target.value)}>
              {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        ))}
        <button onClick={() => { setSearch(""); setFilterNivel("todos"); setFilterPlan("todos"); setFilterGenero("todos"); setFilterEstado("todos"); setFilterImc("todos"); }}
          style={{ ...inputStyle, cursor: "pointer", background: "none", color: "#5a7a5a", alignSelf: "flex-end" }}>
          ✕ Limpiar
        </button>
        <span style={{ fontSize: 11, color: "#4a7a4a", fontFamily: "monospace", alignSelf: "flex-end", padding: "7px 0" }}>{filtered.length}/{users.length}</span>
      </div>

      {/* Toggle vista */}
      <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
        {[["table","▦ Tabla"],["cards","⊞ Cards"]].map(([v, l]) => (
          <button key={v} onClick={() => setView(v)} style={{
            padding: "6px 14px", borderRadius: 4, fontSize: 10, letterSpacing: 1, cursor: "pointer",
            background: view === v ? "#0d2010" : "none",
            border: `1px solid ${view === v ? "#00ffaa40" : "#1a2e1a"}`,
            color: view === v ? "#00ffaa" : "#4a7a4a",
          }}>{l}</button>
        ))}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", padding: 60, color: "#3a5a3a", fontSize: 13, letterSpacing: 1 }}>Sin resultados — ajusta los filtros</div>
      )}

      {/* Vista tabla */}
      {view === "table" && filtered.length > 0 && (
        <div style={{ background: "#0d1a10", border: "1px solid #1a2e1a", borderRadius: 8, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead style={{ background: "#0a120c" }}>
                <tr>
                  <Th label="Usuario" k="nombre" />
                  <Th label="Plan" k="plan" />
                  <Th label="Nivel" k="nivel" />
                  <Th label="Objetivo" k="objetivo" />
                  <th style={{ padding: "10px 14px", fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", textAlign: "left", borderBottom: "1px solid #1a2e1a" }}>Actividad</th>
                  <Th label="IMC" k="imc" />
                  <Th label="Sesiones" k="sesiones" />
                  <Th label="Kcal" k="calorias_quemadas" />
                  <Th label="Última conexión" k="ultima_conexion" />
                  <th style={{ padding: "10px 14px", fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", borderBottom: "1px solid #1a2e1a" }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(u => {
                  const dias  = diasDesde(u.ultima_conexion);
                  const spark = sparkMap[u.id] || [];
                  return (
                    <tr key={u.id} onClick={() => setSelectedUser(u)} style={{ cursor: "pointer", borderBottom: "1px solid #1a2e1a" }}
                      onMouseEnter={e => e.currentTarget.style.background = "#162416"}
                      onMouseLeave={e => e.currentTarget.style.background = ""}>
                      <td style={{ padding: "10px 14px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 18 }}>{u.avatar}</span>
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: u.activo ? "#fff" : "#5a7a5a", textTransform: "capitalize" }}>{u.nombre}</div>
                            <div style={{ fontSize: 9, color: "#4a7a4a" }}>{u.genero} · {u.edad}a</div>
                          </div>
                          {u.reportado && <span title="Reportado" style={{ color: "#ff8800", fontSize: 12 }}>⚑</span>}
                        </div>
                      </td>
                      <td style={{ padding: "10px 14px" }}><Tag color={planColor(u.plan)}>{u.plan}</Tag></td>
                      <td style={{ padding: "10px 14px" }}><Tag color="#ffcc00">{u.nivel}</Tag></td>
                      <td style={{ padding: "10px 14px", fontSize: 11, color: "#7a9a7a" }}>{u.objetivo}</td>
                      <td style={{ padding: "10px 14px" }}>
                        <div dangerouslySetInnerHTML={{ __html: sparkline(spark, u.activo ? "#00ffaa" : "#3a5a3a") }} />
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <span style={{ color: imcColor(u.imc), fontFamily: "monospace", fontSize: 13 }}>{u.imc}</span>
                        <div style={{ fontSize: 9, color: "#4a7a4a" }}>{imcLabel(u.imc)}</div>
                      </td>
                      <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 12, color: "#c8d8c0" }}>{u.sesiones}</td>
                      <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 12, color: "#00ffaa" }}>{(u.calorias_quemadas || 0).toLocaleString()}</td>
                      <td style={{ padding: "10px 14px" }}>
                        <span style={{ fontFamily: "monospace", fontSize: 11, color: dias > 14 ? "#ff8888" : "#7a9a7a" }}>{u.ultima_conexion}</span>
                        {dias > 14 && <div style={{ fontSize: 9, color: "#ff5555" }}>{dias}d sin acceso</div>}
                      </td>
                      <td style={{ padding: "10px 14px" }} onClick={e => e.stopPropagation()}>
                        <button onClick={() => toggleActivo(u.id)} style={{
                          fontSize: 9, padding: "4px 8px", borderRadius: 3, cursor: "pointer",
                          background: u.activo ? "#200d0d" : "#0d2010",
                          border: `1px solid ${u.activo ? "#ff555530" : "#00ffaa30"}`,
                          color: u.activo ? "#ff8888" : "#00ffaa", letterSpacing: 1,
                        }}>
                          {u.activo ? "Desactivar" : "Activar"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ padding: "8px 14px", fontSize: 11, color: "#4a7a4a", background: "#0a120c", borderTop: "1px solid #1a2e1a", display: "flex", justifyContent: "space-between" }}>
            <span>{filtered.length} usuarios mostrados de {users.length}</span>
            <span>Haz clic en una fila para ver el detalle completo</span>
          </div>
        </div>
      )}

      {/* Vista cards */}
      {view === "cards" && filtered.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 }}>
          {filtered.map(u => {
            const dias  = diasDesde(u.ultima_conexion);
            const spark = sparkMap[u.id] || [];
            return (
              <div key={u.id} onClick={() => setSelectedUser(u)} style={{
                background: "#0d1a10", border: `1px solid ${u.reportado ? "#ff880030" : u.activo ? "#1a2e1a" : "#2a1a1a"}`,
                borderRadius: 8, padding: 16, cursor: "pointer", transition: "border-color 0.2s",
              }}
                onMouseEnter={e => e.currentTarget.style.borderColor = "#00ffaa40"}
                onMouseLeave={e => e.currentTarget.style.borderColor = u.reportado ? "#ff880030" : u.activo ? "#1a2e1a" : "#2a1a1a"}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                  <div style={{ width: 38, height: 38, borderRadius: "50%", background: "#162416", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>{u.avatar}</div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: u.activo ? "#fff" : "#5a7a5a", textTransform: "capitalize" }}>{u.nombre}</div>
                    <div style={{ display: "flex", gap: 4, marginTop: 3 }}>
                      <Tag color={planColor(u.plan)}>{u.plan}</Tag>
                      <Tag color={u.activo ? "#00ffaa" : "#ff5555"}>{u.activo ? "●" : "○"}</Tag>
                    </div>
                  </div>
                </div>
                <div dangerouslySetInnerHTML={{ __html: sparkline(spark, u.activo ? "#00ffaa" : "#3a5a3a") }} style={{ marginBottom: 10 }} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  {[
                    ["IMC",       <span style={{ color: imcColor(u.imc) }}>{u.imc}</span>],
                    ["Sesiones",  u.sesiones],
                    ["Kcal",      (u.calorias_quemadas || 0).toLocaleString()],
                    ["Días inac.", <span style={{ color: dias > 14 ? "#ff8888" : "#7a9a7a" }}>{dias}d</span>],
                  ].map(([k, v]) => (
                    <div key={k} style={{ background: "#0a120c", borderRadius: 4, padding: "6px 8px" }}>
                      <div style={{ fontSize: 9, color: "#4a7a4a", textTransform: "uppercase", letterSpacing: 1 }}>{k}</div>
                      <div style={{ fontSize: 13, fontFamily: "monospace", color: "#c8d8c0", marginTop: 2 }}>{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <UserModal />
    </div>
  );
}

// ─── TAB: HISTORIAL ───────────────────────────────────────────────
function TabHistorial() {
  const { historial } = useContext(Ctx);
  const [search,      setSearch]      = useState("");
  const [filterTipo,  setFilterTipo]  = useState("todos");
  const [filterNivel, setFilterNivel] = useState("todos");
  const [page,        setPage]        = useState(1);
  const PER_PAGE = 20;
  const inputStyle = { background: "#162416", border: "1px solid #1a2e1a", borderRadius: 4, color: "#c8d8c0", padding: "7px 12px", fontSize: 11, fontFamily: "monospace", outline: "none" };

  const filtered = useMemo(() => historial
    .filter(h => (h.userName || "").toLowerCase().includes(search.toLowerCase()))
    .filter(h => filterTipo  === "todos" || h.tipo  === filterTipo)
    .filter(h => filterNivel === "todos" || h.nivel === filterNivel),
    [historial, search, filterTipo, filterNivel]);

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const paginated  = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const totCal     = filtered.reduce((s, h) => s + h.calorias, 0);
  const totMin     = filtered.reduce((s, h) => s + h.duracion, 0);

  return (
    <div>
      <SectionTitle>Historial de sesiones</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 20 }}>
        <KPICard val={filtered.length}                                            lbl="Total sesiones"   color="#c8d8c0" />
        <KPICard val={totCal.toLocaleString()}                                    lbl="Kcal totales"     color="#00ffaa" />
        <KPICard val={`${Math.round(totMin / 60)}h`}                              lbl="Tiempo total"     color="#00ccff" />
        <KPICard val={filtered.length ? Math.round(totCal / filtered.length) : 0} lbl="Kcal prom/sesión" color="#ffcc00" />
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16, alignItems: "flex-end" }}>
        <div>
          <div style={{ fontSize: 9, color: "#4a7a4a", letterSpacing: 2, textTransform: "uppercase", marginBottom: 5 }}>Buscar usuario</div>
          <input style={{ ...inputStyle, width: 200 }} placeholder="🔍 Nombre..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <div>
          <div style={{ fontSize: 9, color: "#4a7a4a", letterSpacing: 2, textTransform: "uppercase", marginBottom: 5 }}>Tipo</div>
          <select style={{ ...inputStyle, cursor: "pointer" }} value={filterTipo} onChange={e => { setFilterTipo(e.target.value); setPage(1); }}>
            <option value="todos">Todos</option>
            {tiposEjercicio.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <div style={{ fontSize: 9, color: "#4a7a4a", letterSpacing: 2, textTransform: "uppercase", marginBottom: 5 }}>Nivel</div>
          <select style={{ ...inputStyle, cursor: "pointer" }} value={filterNivel} onChange={e => { setFilterNivel(e.target.value); setPage(1); }}>
            <option value="todos">Todos</option>
            {niveles.map(n => <option key={n}>{n}</option>)}
          </select>
        </div>
        <button onClick={() => { setSearch(""); setFilterTipo("todos"); setFilterNivel("todos"); setPage(1); }}
          style={{ ...inputStyle, cursor: "pointer", background: "none", color: "#5a7a5a", alignSelf: "flex-end" }}>
          ✕ Limpiar
        </button>
        <span style={{ fontSize: 11, color: "#4a7a4a", fontFamily: "monospace", alignSelf: "flex-end", padding: "7px 0" }}>{filtered.length} sesiones</span>
      </div>

      <div style={{ background: "#0d1a10", border: "1px solid #1a2e1a", borderRadius: 8, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead style={{ background: "#0a120c" }}>
              <tr>
                {["Usuario","Fecha","Tipo","Duración","Kcal","Nivel"].map(h => (
                  <th key={h} style={{ padding: "10px 14px", fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", textAlign: "left", borderBottom: "1px solid #1a2e1a" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginated.map(h => (
                <tr key={h.id} style={{ borderBottom: "1px solid #1a2e1a" }}
                  onMouseEnter={e => e.currentTarget.style.background = "#162416"}
                  onMouseLeave={e => e.currentTarget.style.background = ""}>
                  <td style={{ padding: "10px 14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span>{h.avatar}</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#fff", textTransform: "capitalize" }}>{h.userName}</span>
                    </div>
                  </td>
                  <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 11, color: "#7a9a7a" }}>{h.fecha}</td>
                  <td style={{ padding: "10px 14px" }}><Tag color="#00ccff">{h.tipo}</Tag></td>
                  <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 12, color: "#00ccff" }}>{h.duracion} min</td>
                  <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 13, color: "#00ffaa", fontWeight: 700 }}>{h.calorias}</td>
                  <td style={{ padding: "10px 14px" }}><Tag color="#ffcc00">{h.nivel}</Tag></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {totalPages > 1 && (
        <div style={{ display: "flex", gap: 6, marginTop: 14, alignItems: "center", justifyContent: "center" }}>
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
            style={{ padding: "5px 12px", background: "none", border: "1px solid #1a2e1a", color: "#4a7a4a", borderRadius: 4, cursor: "pointer", fontSize: 11, fontFamily: "monospace" }}>‹ Ant</button>
          {Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
            const p = Math.max(1, Math.min(totalPages - 6, page - 3)) + i;
            return (
              <button key={p} onClick={() => setPage(p)} style={{
                padding: "5px 10px", borderRadius: 4, cursor: "pointer", fontSize: 11, fontFamily: "monospace",
                background: p === page ? "#0d2010" : "none",
                border: `1px solid ${p === page ? "#00ffaa40" : "#1a2e1a"}`,
                color: p === page ? "#00ffaa" : "#4a7a4a",
              }}>{p}</button>
            );
          })}
          <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
            style={{ padding: "5px 12px", background: "none", border: "1px solid #1a2e1a", color: "#4a7a4a", borderRadius: 4, cursor: "pointer", fontSize: 11, fontFamily: "monospace" }}>Sig ›</button>
          <span style={{ fontSize: 11, color: "#4a7a4a", fontFamily: "monospace", marginLeft: 8 }}>{page}/{totalPages}</span>
        </div>
      )}
    </div>
  );
}

// ─── TAB: ESTADÍSTICAS ────────────────────────────────────────────
function TabEstadisticas() {
  const { users, kpis } = useContext(Ctx);
  const total = users.length;

  const topKcal  = [...users].sort((a, b) => (b.calorias_quemadas || 0) - (a.calorias_quemadas || 0)).slice(0, 10);
  const topSes   = [...users].sort((a, b) => (b.sesiones || 0) - (a.sesiones || 0)).slice(0, 10);
  const maxKcal  = topKcal[0]?.calorias_quemadas || 1;
  const maxSes   = topSes[0]?.sesiones || 1;

  const imcDist = [
    { label: "Bajo peso",  color: "#00ccff", n: users.filter(u => u.imc < 18.5).length },
    { label: "Normal",     color: "#00ffaa", n: users.filter(u => u.imc >= 18.5 && u.imc < 25).length },
    { label: "Sobrepeso",  color: "#ffcc00", n: users.filter(u => u.imc >= 25 && u.imc < 30).length },
    { label: "Obesidad",   color: "#ff5555", n: users.filter(u => u.imc >= 30).length },
  ];

  const DonutChart = ({ slices, size = 130 }) => {
    const r = 48, cx = size / 2, cy = size / 2, circ = 2 * Math.PI * r;
    const tot = slices.reduce((s, d) => s + d.n, 0);
    let off = 0;
    const arcs = slices.map(d => {
      const dash = tot ? (d.n / tot) * circ : 0;
      const s = { ...d, dash, off };
      off += dash;
      return s;
    });
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1a2e1a" strokeWidth={16} />
        {arcs.map((s, i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={s.color} strokeWidth={16}
            strokeDasharray={`${s.dash} ${circ - s.dash}`} strokeDashoffset={-s.off}
            style={{ transform: `rotate(-90deg)`, transformOrigin: `${cx}px ${cy}px` }} />
        ))}
        <text x={cx} y={cy - 4} textAnchor="middle" fill="#fff" fontSize="18" fontFamily="monospace" fontWeight="700">{tot}</text>
        <text x={cx} y={cy + 14} textAnchor="middle" fill="#4a7a4a" fontSize="8" letterSpacing="2">TOTAL</text>
      </svg>
    );
  };

  return (
    <div>
      <SectionTitle>Estadísticas detalladas</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 20 }}>
        <KPICard val={kpis?.imc_promedio}   lbl="IMC promedio"        color={imcColor(parseFloat(kpis?.imc_promedio || 0))} />
        <KPICard val={kpis?.grasa_promedio ? kpis.grasa_promedio + "%" : "—"} lbl="% grasa prom." color="#00ccff" />
        <KPICard val={avg(users, "calorias_quemadas")} lbl="Kcal quemadas prom." color="#00ffaa" />
        <KPICard val={avg(users, "sesiones")}          lbl="Sesiones promedio"   color="#ffcc00" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, marginBottom: 16 }}>
        <Card>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 14 }}>Distribución IMC</div>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}><DonutChart slices={imcDist} /></div>
          {imcDist.map(c => <BarRow key={c.label} label={c.label} val={c.n} max={Math.max(...imcDist.map(x => x.n), 1)} color={c.color} count={`${c.n} (${total ? ((c.n / total) * 100).toFixed(0) : 0}%)`} />)}
        </Card>

        <Card>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 14 }}>Distribución por género</div>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
            <DonutChart slices={[
              { label: "Masculino", color: "#00ccff", n: users.filter(u => u.genero === "Masculino").length },
              { label: "Femenino",  color: "#ff88cc", n: users.filter(u => u.genero === "Femenino").length },
            ]} />
          </div>
          {[{ label: "Masculino", color: "#00ccff" }, { label: "Femenino", color: "#ff88cc" }].map(g => {
            const n = users.filter(u => u.genero === g.label).length;
            return <BarRow key={g.label} label={g.label} val={n} max={total} color={g.color} count={`${n} (${total ? ((n / total) * 100).toFixed(0) : 0}%)`} />;
          })}
        </Card>

        <Card>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 14 }}>Distribución por nivel</div>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
            <DonutChart slices={niveles.map((n, i) => ({ label: n, color: ["#00ffaa","#00ccff","#ffcc00"][i], n: users.filter(u => u.nivel === n).length }))} />
          </div>
          {niveles.map((n, i) => {
            const count = users.filter(u => u.nivel === n).length;
            return <BarRow key={n} label={n} val={count} max={total} color={["#00ffaa","#00ccff","#ffcc00"][i]} count={`${count} (${total ? ((count / total) * 100).toFixed(0) : 0}%)`} />;
          })}
        </Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <Card>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 16 }}>Top 10 — Calorías quemadas</div>
          {topKcal.map((u, i) => (
            <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <span style={{ fontSize: 10, color: "#4a7a4a", fontFamily: "monospace", minWidth: 18 }}>{i + 1}</span>
              <span style={{ fontSize: 11, color: "#fff", minWidth: 90, textTransform: "capitalize" }}>{u.avatar} {u.nombre}</span>
              <div style={{ flex: 1, height: 6, background: "#1a2e1a", borderRadius: 3 }}>
                <div style={{ width: `${((u.calorias_quemadas || 0) / maxKcal) * 100}%`, height: "100%", background: "#00ffaa", borderRadius: 3 }} />
              </div>
              <span style={{ fontFamily: "monospace", fontSize: 11, color: "#00ffaa", minWidth: 70, textAlign: "right" }}>{(u.calorias_quemadas || 0).toLocaleString()} kcal</span>
            </div>
          ))}
        </Card>

        <Card>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 16 }}>Top 10 — Más sesiones</div>
          {topSes.map((u, i) => (
            <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <span style={{ fontSize: 10, color: "#4a7a4a", fontFamily: "monospace", minWidth: 18 }}>{i + 1}</span>
              <span style={{ fontSize: 11, color: "#fff", minWidth: 90, textTransform: "capitalize" }}>{u.avatar} {u.nombre}</span>
              <div style={{ flex: 1, height: 6, background: "#1a2e1a", borderRadius: 3 }}>
                <div style={{ width: `${((u.sesiones || 0) / maxSes) * 100}%`, height: "100%", background: "linear-gradient(90deg,#ffcc00,#ff8844)", borderRadius: 3 }} />
              </div>
              <span style={{ fontFamily: "monospace", fontSize: 11, color: "#ffcc00", minWidth: 50, textAlign: "right" }}>{u.sesiones} ses.</span>
            </div>
          ))}
        </Card>
      </div>

      <Card style={{ marginTop: 16 }}>
        <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 16 }}>Métricas promedio por nivel</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
          {niveles.map((n, i) => {
            const grupo = users.filter(u => u.nivel === n);
            const color = ["#00ffaa","#00ccff","#ffcc00"][i];
            return (
              <div key={n} style={{ background: "#162416", border: `1px solid ${color}25`, borderRadius: 6, padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                  <Tag color={color}>{n}</Tag>
                  <span style={{ fontSize: 10, color: "#5a7a5a" }}>{grupo.length} usuarios</span>
                </div>
                {[
                  ["Kcal prom.",    Math.round(parseFloat(avg(grupo, "calorias_quemadas"))).toLocaleString()],
                  ["Sesiones prom.", avg(grupo, "sesiones")],
                  ["IMC prom.",      avg(grupo, "imc")],
                  ["Min activos",    Math.round(parseFloat(avg(grupo, "minutos_activos")))],
                  ["Edad prom.",     avg(grupo, "edad")],
                ].map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid #1a2e1a" }}>
                    <span style={{ fontSize: 10, color: "#5a7a5a" }}>{k}</span>
                    <span style={{ fontFamily: "monospace", fontSize: 12, color }}>{v}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ─── TAB: ALERTAS ─────────────────────────────────────────────────
function TabAlertas() {
  const { users, setSelectedUser, toggleActivo, addNotif } = useContext(Ctx);

  const inactivos  = users.filter(u => diasDesde(u.ultima_conexion) > 14 && u.activo).sort((a, b) => diasDesde(b.ultima_conexion) - diasDesde(a.ultima_conexion));
  const imcAlto    = users.filter(u => u.imc >= 30);
  const imcBajo    = users.filter(u => u.imc < 18.5);
  const reportados = users.filter(u => u.reportado);

  const AlertSection = ({ title, color, icon, items, renderItem }) => (
    <Card style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 18 }}>{icon}</span>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color, letterSpacing: 1 }}>{title}</div>
            <div style={{ fontSize: 10, color: "#5a7a5a" }}>{items.length} usuarios</div>
          </div>
        </div>
        <div style={{ fontSize: 24, fontWeight: 700, color, fontFamily: "monospace", background: color + "15", padding: "4px 14px", borderRadius: 6, border: `1px solid ${color}30` }}>{items.length}</div>
      </div>
      {items.length === 0 && <div style={{ textAlign: "center", padding: 24, color: "#3a5a3a", fontSize: 12 }}>✓ Sin alertas en esta categoría</div>}
      {items.map(u => renderItem(u))}
    </Card>
  );

  return (
    <div>
      <SectionTitle>Centro de alertas</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 20 }}>
        <KPICard val={inactivos.length}  lbl="Inactivos +14d"     color="#ffcc00" />
        <KPICard val={imcAlto.length}    lbl="Obesidad (IMC≥30)"  color="#ff5555" />
        <KPICard val={imcBajo.length}    lbl="Bajo peso"           color="#00ccff" />
        <KPICard val={reportados.length} lbl="Reportados"          color="#ff8800" />
      </div>

      <AlertSection title="Usuarios inactivos (+14 días sin conexión)" color="#ffcc00" icon="⚠" items={inactivos} renderItem={u => {
        const dias = diasDesde(u.ultima_conexion);
        return (
          <div key={u.id} onClick={() => setSelectedUser(u)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid #1a2e1a", cursor: "pointer" }}
            onMouseEnter={e => e.currentTarget.style.background = "#162416"}
            onMouseLeave={e => e.currentTarget.style.background = ""}>
            <span style={{ fontSize: 20 }}>{u.avatar}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#fff", textTransform: "capitalize" }}>{u.nombre}</div>
              <div style={{ fontSize: 10, color: "#5a7a5a" }}>{u.nivel} · {u.plan} · {u.objetivo}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#ff8888", fontFamily: "monospace" }}>{dias}d</div>
              <div style={{ fontSize: 9, color: "#5a7a5a" }}>sin acceso</div>
            </div>
            <button onClick={e => { e.stopPropagation(); addNotif(`Notificación enviada a ${u.nombre}`, "ok"); }}
              style={{ padding: "5px 12px", background: "#1a2010", border: "1px solid #ffcc0030", color: "#ffcc00", borderRadius: 4, cursor: "pointer", fontSize: 10 }}>
              Notificar
            </button>
          </div>
        );
      }} />

      <AlertSection title="Usuarios con obesidad (IMC ≥ 30)" color="#ff5555" icon="⚕" items={imcAlto} renderItem={u => (
        <div key={u.id} onClick={() => setSelectedUser(u)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid #1a2e1a", cursor: "pointer" }}
          onMouseEnter={e => e.currentTarget.style.background = "#162416"}
          onMouseLeave={e => e.currentTarget.style.background = ""}>
          <span style={{ fontSize: 20 }}>{u.avatar}</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#fff", textTransform: "capitalize" }}>{u.nombre}</div>
            <div style={{ fontSize: 10, color: "#5a7a5a" }}>{u.edad} años · {u.peso} kg · {u.altura} cm</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: imcColor(u.imc), fontFamily: "monospace" }}>{u.imc}</div>
            <div style={{ fontSize: 9, color: "#5a7a5a" }}>{imcLabel(u.imc)}</div>
          </div>
        </div>
      )} />

      <AlertSection title="Usuarios con bajo peso (IMC < 18.5)" color="#00ccff" icon="⚕" items={imcBajo} renderItem={u => (
        <div key={u.id} onClick={() => setSelectedUser(u)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid #1a2e1a", cursor: "pointer" }}>
          <span style={{ fontSize: 20 }}>{u.avatar}</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#fff", textTransform: "capitalize" }}>{u.nombre}</div>
            <div style={{ fontSize: 10, color: "#5a7a5a" }}>{u.edad} años · {u.peso} kg</div>
          </div>
          <div style={{ fontFamily: "monospace", fontSize: 18, color: "#00ccff", fontWeight: 700 }}>{u.imc}</div>
        </div>
      )} />

      <AlertSection title="Usuarios reportados" color="#ff8800" icon="⚑" items={reportados} renderItem={u => (
        <div key={u.id} onClick={() => setSelectedUser(u)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid #1a2e1a", cursor: "pointer" }}>
          <span style={{ fontSize: 20 }}>{u.avatar}</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#fff", textTransform: "capitalize" }}>{u.nombre}</div>
            <div style={{ fontSize: 10, color: "#5a7a5a" }}>{u.nivel} · {u.plan} · Registrado {u.fecha_registro}</div>
          </div>
          <button onClick={e => e.stopPropagation()} style={{ padding: "5px 12px", background: "#1a0a0a", border: "1px solid #ff880030", color: "#ff8800", borderRadius: 4, cursor: "pointer", fontSize: 10 }}>
            Revisar
          </button>
        </div>
      )} />
    </div>
  );
}

// ─── TAB: IMC ─────────────────────────────────────────────────────
function calcIMC(peso, altura) {
  return parseFloat((peso / ((altura / 100) ** 2)).toFixed(1));
}

function TabIMC() {
  const { users } = useContext(Ctx);
  const [peso,   setPeso]   = useState("");
  const [altura, setAltura] = useState("");

  const imc = peso && altura && parseFloat(peso) > 0 && parseFloat(altura) > 0
    ? calcIMC(parseFloat(peso), parseFloat(altura)) : null;

  const sortedByImc = [...users].sort((a, b) => a.imc - b.imc);
  const maxImc      = sortedByImc[sortedByImc.length - 1]?.imc || 40;
  const inputStyle  = { background: "#162416", border: "1px solid #1a2e1a", borderRadius: 4, color: "#c8d8c0", padding: "7px 12px", fontSize: 12, fontFamily: "monospace", outline: "none", width: "100%", boxSizing: "border-box" };

  return (
    <div>
      <SectionTitle>Análisis de IMC</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 16 }}>
        <div>
          <Card style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 14 }}>Calculadora IMC</div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 10, color: "#5a7a5a", marginBottom: 5 }}>Peso (kg)</div>
              <input style={inputStyle} type="number" placeholder="Ej: 70" value={peso} onChange={e => setPeso(e.target.value)} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 10, color: "#5a7a5a", marginBottom: 5 }}>Altura (cm)</div>
              <input style={inputStyle} type="number" placeholder="Ej: 170" value={altura} onChange={e => setAltura(e.target.value)} />
            </div>
            {imc ? (
              <div style={{ textAlign: "center", padding: 16, background: "#162416", borderRadius: 6, border: `1px solid ${imcColor(imc)}30` }}>
                <div style={{ fontSize: 48, fontWeight: 700, color: imcColor(imc), fontFamily: "monospace" }}>{imc}</div>
                <div style={{ fontSize: 14, color: imcColor(imc), letterSpacing: 2, marginTop: 4 }}>{imcLabel(imc)}</div>
                <div style={{ fontSize: 11, color: "#5a7a5a", marginTop: 10, lineHeight: 1.6 }}>
                  {imc < 18.5 && "Considera aumentar ingesta calórica y proteínas."}
                  {imc >= 18.5 && imc < 25 && "Índice dentro del rango saludable."}
                  {imc >= 25   && imc < 30 && "Considera actividad aeróbica y ajuste calórico."}
                  {imc >= 30   && "Se recomienda consulta médica especializada."}
                </div>
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: 20, color: "#3a5a3a", fontSize: 12 }}>Ingresa peso y altura para calcular</div>
            )}
          </Card>

          <Card>
            <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 14 }}>Distribución del grupo</div>
            {[
              { label: "Bajo peso",  color: "#00ccff", filter: u => u.imc < 18.5 },
              { label: "Normal",     color: "#00ffaa", filter: u => u.imc >= 18.5 && u.imc < 25 },
              { label: "Sobrepeso",  color: "#ffcc00", filter: u => u.imc >= 25   && u.imc < 30 },
              { label: "Obesidad",   color: "#ff5555", filter: u => u.imc >= 30 },
            ].map(c => {
              const n = users.filter(c.filter).length;
              return (
                <div key={c.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid #1a2e1a" }}>
                  <div>
                    <div style={{ fontSize: 12, color: c.color }}>{c.label}</div>
                    <div style={{ fontSize: 9, color: "#5a7a5a" }}>{users.length ? ((n / users.length) * 100).toFixed(0) : 0}% del grupo</div>
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 700, color: c.color, fontFamily: "monospace" }}>{n}</div>
                </div>
              );
            })}
          </Card>
        </div>

        <Card>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#4a7a4a", textTransform: "uppercase", marginBottom: 14 }}>IMC de todos los usuarios (ordenado)</div>
          <div style={{ maxHeight: 500, overflowY: "auto" }}>
            {sortedByImc.map(u => (
              <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: "1px solid #1a2e1a" }}>
                <span style={{ fontSize: 16 }}>{u.avatar}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#fff", textTransform: "capitalize", minWidth: 90 }}>{u.nombre}</span>
                <Tag color="#ffcc00">{u.nivel}</Tag>
                <div style={{ flex: 1, height: 5, background: "#1a2e1a", borderRadius: 3 }}>
                  <div style={{ width: `${(u.imc / maxImc) * 100}%`, height: "100%", background: imcColor(u.imc), borderRadius: 3 }} />
                </div>
                <span style={{ fontFamily: "monospace", fontSize: 14, color: imcColor(u.imc), minWidth: 38, textAlign: "right" }}>{u.imc}</span>
                <span style={{ fontSize: 9, color: "#5a7a5a", minWidth: 70, textAlign: "right" }}>{imcLabel(u.imc)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ─── TABS CONFIG ──────────────────────────────────────────────────
const TABS = [
  { id: "dashboard", label: "Dashboard",    icon: "◈" },
  { id: "usuarios",  label: "Usuarios",     icon: "◉" },
  { id: "historial", label: "Historial",    icon: "◎" },
  { id: "stats",     label: "Estadísticas", icon: "▦" },
  { id: "alertas",   label: "Alertas",      icon: "⚠" },
  { id: "imc",       label: "IMC",          icon: "⚕" },
];

function AlertBadge() {
  const { users } = useContext(Ctx);
  const n = users.filter(u =>
    (diasDesde(u.ultima_conexion) > 14 && u.activo) ||
    u.imc >= 30 || u.imc < 18.5 || u.reportado
  ).length;
  if (!n) return null;
  return (
    <span style={{ fontSize: 9, background: "#ff5555", color: "#fff", borderRadius: 99, padding: "2px 6px", fontFamily: "monospace", marginLeft: 2 }}>
      {n}
    </span>
  );
}

// ─── APP ROOT ─────────────────────────────────────────────────────
export default function App() {
  const [activeTab, setActiveTab] = useState("dashboard");

  return (
    <AppProvider>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Share+Tech+Mono&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #080d0f; }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: #0d1a10; }
        ::-webkit-scrollbar-thumb { background: #1a3a1a; border-radius: 3px; }
        @keyframes slideIn  { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes loadBar  { 0% { width: 0%; } 60% { width: 80%; } 100% { width: 100%; } }
        select option { background: #0d1a10; color: #c8d8c0; }
      `}</style>

      <AppContent activeTab={activeTab} setActiveTab={setActiveTab} />
    </AppProvider>
  );
}

function AppContent({ activeTab, setActiveTab }) {
  const { loading } = useContext(Ctx);
  if (loading) return <LoadingScreen />;

  return (
    <div style={{ minHeight: "100vh", background: "#080d0f", fontFamily: "'Share Tech Mono', 'Courier New', monospace", color: "#c8d8c0" }}>
      {/* Header */}
      <div style={{ background: "linear-gradient(180deg,#0d1a10 0%,#080d0f 100%)", borderBottom: "1px solid #1a2e1a", padding: "0 32px", display: "flex", alignItems: "center", justifyContent: "space-between", height: 56, position: "sticky", top: 0, zIndex: 100 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#00ffaa", letterSpacing: 3 }}>
            FITNESS<span style={{ color: "#1a3a1a" }}>/</span>PISTA
          </div>
          <div style={{ fontSize: 9, letterSpacing: 2, color: "#2a5a2a", textTransform: "uppercase", borderLeft: "1px solid #1a3a1a", paddingLeft: 14 }}>
            PANEL DE ADMINISTRADOR
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ fontSize: 10, letterSpacing: 2, color: "#2a6a2a", display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#00ffaa", display: "inline-block", boxShadow: "0 0 6px #00ffaa" }} />
            EN LÍNEA
          </div>
          <div style={{ fontSize: 10, color: "#3a6a3a" }}>
            {new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "short" })}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ borderBottom: "1px solid #1a2e1a", background: "#0a120c", padding: "0 32px", display: "flex", gap: 2 }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
            padding: "14px 18px", background: "none", border: "none", cursor: "pointer",
            fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", fontFamily: "monospace",
            color: activeTab === t.id ? "#00ffaa" : "#3a6a3a",
            borderBottom: `2px solid ${activeTab === t.id ? "#00ffaa" : "transparent"}`,
            transition: "color 0.2s, border-color 0.2s",
            display: "flex", alignItems: "center", gap: 6,
          }}>
            <span style={{ fontSize: 13 }}>{t.icon}</span> {t.label}
            {t.id === "alertas" && <AlertBadge />}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ padding: "28px 32px", maxWidth: 1400, margin: "0 auto" }}>
        {activeTab === "dashboard" && <TabDashboard />}
        {activeTab === "usuarios"  && <TabUsuarios />}
        {activeTab === "historial" && <TabHistorial />}
        {activeTab === "stats"     && <TabEstadisticas />}
        {activeTab === "alertas"   && <TabAlertas />}
        {activeTab === "imc"       && <TabIMC />}
      </div>

      <Toasts />
    </div>
  );
}