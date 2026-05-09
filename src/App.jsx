import { useState, useEffect, useRef, useCallback } from "react";
import { LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, RadialBarChart, RadialBar } from "recharts";

// ─────────────────────────────────────────────
// CARBON CALCULATION ENGINE
// ─────────────────────────────────────────────

const GRID_INTENSITY = {
  "eu-north-1": 0.008, "sa-east-1": 0.074, "us-west-2": 0.136,
  "ca-central-1": 0.130, "eu-west-2": 0.228, "eu-west-1": 0.316,
  "eu-central-1": 0.338, "us-east-1": 0.415, "us-east-2": 0.440,
  "ap-southeast-1": 0.431, "us-west-1": 0.210, "ap-northeast-1": 0.506,
  "ap-south-1": 0.708,
};

const REGION_NAMES = {
  "eu-north-1": "Stockholm 🇸🇪", "sa-east-1": "São Paulo 🇧🇷", "us-west-2": "Oregon 🇺🇸",
  "ca-central-1": "Canada Central 🇨🇦", "eu-west-2": "London 🇬🇧", "eu-west-1": "Ireland 🇮🇪",
  "eu-central-1": "Frankfurt 🇩🇪", "us-east-1": "Virginia 🇺🇸", "us-east-2": "Ohio 🇺🇸",
  "ap-southeast-1": "Singapore 🇸🇬", "us-west-1": "N. California 🇺🇸", "ap-northeast-1": "Tokyo 🇯🇵",
  "ap-south-1": "Mumbai 🇮🇳",
};

const INSTANCE_WATTAGE = {
  "t3.nano": 2, "t3.micro": 4, "t3.small": 8, "t3.medium": 16,
  "t3.large": 32, "t3.xlarge": 64, "m5.large": 30, "m5.xlarge": 60,
  "m5.2xlarge": 120, "c5.large": 35, "c5.xlarge": 70, "r5.large": 28,
  "p3.2xlarge": 250,
};

const PUE_MAP = { AWS: 1.135, GCP: 1.100, Azure: 1.185, DigitalOcean: 1.200, Other: 1.580 };

function calcEnergy(computeHours, instanceType, provider) {
  const w = INSTANCE_WATTAGE[instanceType] || 20;
  const pue = PUE_MAP[provider] || 1.5;
  return (w * computeHours * pue) / 1000;
}

function calcCO2({ computeHours = 0, storageGB = 0, dataTransferGB = 0, instanceType = "t3.medium", provider = "AWS", region = "us-east-1" }) {
  const gi = GRID_INTENSITY[region] || 0.4;
  const energy = calcEnergy(computeHours, instanceType, provider);
  return energy * gi + storageGB * 0.000392 * Math.max(computeHours, 1) + dataTransferGB * 0.00057;
}

function calcCost(h, s, t) {
  return h * 0.0416 + s * 0.000032 + t * 0.09;
}

function calcGreenScore({ region, provider, co2Kg, computeHours, dataTransferGB }) {
  const gi = GRID_INTENSITY[region] || 0.4;
  const regionScore = Math.max(0, 30 - (gi / 0.708) * 30);
  const pue = PUE_MAP[provider] || 1.5;
  const pueScore = Math.max(0, 20 - ((pue - 1.0) / 0.58) * 20);
  const emPerHour = computeHours > 0 ? co2Kg / computeHours : co2Kg;
  const emScore = Math.max(0, 30 - emPerHour * 30);
  const transferScore = 20 - Math.min(20, (dataTransferGB / 100) * 20);
  return Math.round(Math.min(100, regionScore + pueScore + emScore + transferScore));
}

// ─────────────────────────────────────────────
// SAMPLE DATA GENERATOR (30 days)
// ─────────────────────────────────────────────
function generateSampleData() {
  const providers = ["AWS", "GCP", "Azure"];
  const regionsByProvider = {
    AWS: ["us-east-1", "us-west-2", "eu-west-1", "eu-north-1"],
    GCP: ["us-east-1", "eu-central-1", "ap-southeast-1"],
    Azure: ["us-east-2", "eu-west-2", "ap-northeast-1"],
  };
  const services = ["Compute", "Storage", "Database", "Networking"];
  const instances = ["t3.medium", "t3.large", "m5.large", "m5.xlarge", "c5.large", "r5.large"];

  const entries = [];
  for (let d = 29; d >= 0; d--) {
    const date = new Date();
    date.setDate(date.getDate() - d);
    const numEntries = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < numEntries; i++) {
      const provider = providers[Math.floor(Math.random() * providers.length)];
      const region = regionsByProvider[provider][Math.floor(Math.random() * regionsByProvider[provider].length)];
      const service = services[Math.floor(Math.random() * services.length)];
      const instanceType = instances[Math.floor(Math.random() * instances.length)];
      const computeHours = service === "Storage" ? Math.random() * 2 : 2 + Math.random() * 20;
      const storageGB = service === "Storage" ? 100 + Math.random() * 900 : 10 + Math.random() * 150;
      const dataTransferGB = service === "Networking" ? 20 + Math.random() * 80 : 1 + Math.random() * 25;
      const energyKWh = calcEnergy(computeHours, instanceType, provider);
      const co2Kg = calcCO2({ computeHours, storageGB, dataTransferGB, instanceType, provider, region });
      const costUSD = calcCost(computeHours, storageGB, dataTransferGB);
      const greenScore = calcGreenScore({ region, provider, co2Kg, computeHours, dataTransferGB });
      const rec = new Date(date);
      rec.setHours(Math.floor(Math.random() * 23), Math.floor(Math.random() * 59));
      entries.push({
        id: `${d}-${i}`, provider, region, service, instanceType,
        computeHours: +computeHours.toFixed(2), storageGB: +storageGB.toFixed(1),
        dataTransferGB: +dataTransferGB.toFixed(2), energyKWh: +energyKWh.toFixed(4),
        co2Kg: +co2Kg.toFixed(4), costUSD: +costUSD.toFixed(4),
        greenScore, recordedAt: rec.toISOString(),
      });
    }
  }
  return entries;
}

// ─────────────────────────────────────────────
// RECOMMENDATIONS ENGINE
// ─────────────────────────────────────────────
function generateRecommendations(stats) {
  const recs = [];
  const { avgDailyCO2, avgDailyTransfer, topRegion, avgGreenScore, totalComputeHours, totalEntries } = stats;
  const gi = GRID_INTENSITY[topRegion] || 0.4;
  const savings = ((gi - 0.008) / gi * 100).toFixed(0);

  if (gi > 0.15) recs.push({ id: "region", priority: "high", category: "Region", icon: "🌍", title: "Switch to Low-Carbon Region", desc: `Your primary region (${topRegion}) has ${gi} kgCO₂/kWh. Moving to eu-north-1 (Stockholm, 0.008) cuts compute emissions by ${savings}%.`, saving: +savings, difficulty: "Medium" });
  if (totalComputeHours / Math.max(totalEntries, 1) > 10) recs.push({ id: "shift", priority: "high", category: "Scheduling", icon: "⏰", title: "Shift Batch Jobs to Off-Peak", desc: "Schedule non-urgent jobs during 10 PM–6 AM when the grid uses less fossil fuel. AWS EventBridge or GCP Cloud Scheduler can automate this.", saving: 20, difficulty: "Easy" });
  if (avgGreenScore < 65) recs.push({ id: "resize", priority: "high", category: "Compute", icon: "📐", title: "Right-Size Instances", desc: "Instances running below 40% CPU are wasting energy. Use AWS Compute Optimizer to identify and downsize them — reducing compute energy by 30–50%.", saving: 35, difficulty: "Easy" });
  if (avgDailyTransfer > 30) recs.push({ id: "cdn", priority: "medium", category: "Networking", icon: "🌐", title: "Enable CDN + Brotli Compression", desc: `Daily transfer of ${avgDailyTransfer.toFixed(1)} GB generates ${(avgDailyTransfer * 0.00057).toFixed(3)} kgCO₂/day. CloudFront + Brotli compression can cut this 50%.`, saving: 45, difficulty: "Medium" });
  recs.push({ id: "spot", priority: "medium", category: "Cost", icon: "💡", title: "Use Spot / Preemptible Instances", desc: "Spot instances run on spare capacity, improving overall grid utilization efficiency by 60–90% less cost and lower idle energy waste.", saving: 25, difficulty: "Medium" });
  recs.push({ id: "serverless", priority: "low", category: "Architecture", icon: "⚡", title: "Migrate APIs to Serverless", desc: "Lambda/Cloud Functions only consume energy during execution — zero idle waste. For APIs under 30% utilization, this can cut emissions 70%+.", saving: 70, difficulty: "Hard" });
  recs.push({ id: "storage", priority: "low", category: "Storage", icon: "🗄️", title: "Storage Lifecycle Policies", desc: "Move cold data to Glacier/Nearline/Archive tiers. Cold storage uses 70% less energy. Automated lifecycle rules = zero manual effort.", saving: 15, difficulty: "Easy" });
  if (avgDailyCO2 > 4) recs.push({ id: "carbon-aware", priority: "high", category: "Advanced", icon: "🔬", title: "Carbon-Aware Scheduling", desc: "The Green Software Foundation's Carbon-Aware SDK + Electricity Maps API let you automatically run workloads when the grid is cleanest.", saving: 30, difficulty: "Hard" });
  const order = { high: 0, medium: 1, low: 2 };
  return recs.sort((a, b) => order[a.priority] - order[b.priority]);
}

// ─────────────────────────────────────────────
// MAIN APP
// ─────────────────────────────────────────────
export default function App() {
  const [entries, setEntries] = useState(() => generateSampleData());
  const [tab, setTab] = useState("dashboard");
  const [refreshKey, setRefreshKey] = useState(0);

  const handleAdd = (entry) => {
    setEntries(prev => [entry, ...prev]);
    setRefreshKey(k => k + 1);
    setTab("dashboard");
  };

  // Derived stats
  const stats = computeStats(entries);

  return (
    <div style={S.app}>
      <style>{CSS}</style>
      <Header tab={tab} setTab={setTab} />
      <main style={S.main}>
        {tab === "dashboard"   && <DashboardView key={refreshKey} entries={entries} stats={stats} />}
        {tab === "log"         && <LogView onAdd={handleAdd} />}
        {tab === "simulate"    && <SimulateView stats={stats} />}
        {tab === "optimize"    && <OptimizeView stats={stats} />}
        {tab === "history"     && <HistoryView entries={entries} onDelete={(id) => setEntries(prev => prev.filter(e => e.id !== id))} />}
      </main>
      <footer style={S.footer}>
        <span style={S.footerText}>GreenCloud v1.0 · Carbon data: IEA 2023 · Cloud Carbon Footprint methodology · {entries.length} records loaded</span>
      </footer>
    </div>
  );
}

function computeStats(entries) {
  if (!entries.length) return null;
  const totalCO2 = entries.reduce((s, e) => s + e.co2Kg, 0);
  const totalEnergy = entries.reduce((s, e) => s + e.energyKWh, 0);
  const totalCost = entries.reduce((s, e) => s + e.costUSD, 0);
  const totalCompute = entries.reduce((s, e) => s + e.computeHours, 0);
  const totalTransfer = entries.reduce((s, e) => s + e.dataTransferGB, 0);
  const avgGreenScore = entries.reduce((s, e) => s + e.greenScore, 0) / entries.length;
  const regionCounts = {};
  entries.forEach(e => { regionCounts[e.region] = (regionCounts[e.region] || 0) + 1; });
  const topRegion = Object.keys(regionCounts).sort((a, b) => regionCounts[b] - regionCounts[a])[0];
  const providerCO2 = {};
  entries.forEach(e => { providerCO2[e.provider] = (providerCO2[e.provider] || 0) + e.co2Kg; });
  const daySpan = 30;
  // Aggregate by day
  const byDay = {};
  entries.forEach(e => {
    const d = e.recordedAt.slice(0, 10);
    if (!byDay[d]) byDay[d] = { date: d, co2Kg: 0, energyKWh: 0, costUSD: 0, greenScore: 0, n: 0 };
    byDay[d].co2Kg += e.co2Kg;
    byDay[d].energyKWh += e.energyKWh;
    byDay[d].costUSD += e.costUSD;
    byDay[d].greenScore += e.greenScore;
    byDay[d].n++;
  });
  const trends = Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)).map(d => ({
    ...d, co2Kg: +d.co2Kg.toFixed(3), energyKWh: +d.energyKWh.toFixed(3),
    costUSD: +d.costUSD.toFixed(2), greenScore: +(d.greenScore / d.n).toFixed(1),
    label: d.date.slice(5),
  }));
  const serviceCO2 = {};
  entries.forEach(e => { serviceCO2[e.service] = (serviceCO2[e.service] || 0) + e.co2Kg; });
  const alerts = [];
  const avgDailyCO2 = totalCO2 / daySpan;
  const avgDailyTransfer = totalTransfer / daySpan;
  const avgDailyEnergy = totalEnergy / daySpan;
  if (avgDailyCO2 > 5) alerts.push({ type: "danger", metric: "CO₂", msg: `Daily CO₂ (${avgDailyCO2.toFixed(2)} kg) exceeds 5 kg eco-threshold`, action: "Right-size instances or switch to a greener region" });
  if (avgDailyEnergy > 10) alerts.push({ type: "warning", metric: "Energy", msg: `Daily energy (${avgDailyEnergy.toFixed(2)} kWh) exceeds 10 kWh threshold`, action: "Enable auto-scaling and review idle compute" });
  if (avgDailyTransfer > 50) alerts.push({ type: "warning", metric: "Transfer", msg: `Daily transfer (${avgDailyTransfer.toFixed(1)} GB) is high`, action: "Implement CDN caching and data compression" });
  return {
    totalCO2: +totalCO2.toFixed(3), totalEnergy: +totalEnergy.toFixed(3),
    totalCost: +totalCost.toFixed(2), totalCompute: +totalCompute.toFixed(1),
    totalTransfer: +totalTransfer.toFixed(1), avgGreenScore: +avgGreenScore.toFixed(1),
    avgDailyCO2: +(totalCO2 / daySpan).toFixed(3), avgDailyEnergy: +(totalEnergy / daySpan).toFixed(3),
    avgDailyTransfer: +(totalTransfer / daySpan).toFixed(1),
    totalEntries: entries.length, topRegion, providerCO2, serviceCO2, trends, alerts,
  };
}

// ─────────────────────────────────────────────
// HEADER
// ─────────────────────────────────────────────
const TABS = [
  { id: "dashboard", label: "Dashboard",  icon: "◈" },
  { id: "log",       label: "Log Usage",  icon: "⊕" },
  { id: "simulate",  label: "Simulate",   icon: "⇄" },
  { id: "optimize",  label: "Optimize",   icon: "◉" },
  { id: "history",   label: "History",    icon: "≡" },
];

function Header({ tab, setTab }) {
  return (
    <header style={S.header}>
      <div style={S.logo}>
        <span style={S.logoLeaf}>🌿</span>
        <span style={S.logoWord}>Green<strong>Cloud</strong></span>
        <span style={S.badge}>BETA</span>
      </div>
      <nav style={S.nav}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{ ...S.navBtn, ...(tab === t.id ? S.navActive : {}) }}>
            <span style={S.navIcon}>{t.icon}</span>{t.label}
          </button>
        ))}
      </nav>
      <div style={S.pulse}><span style={S.dot} /><span style={S.live}>LIVE</span></div>
    </header>
  );
}

// ─────────────────────────────────────────────
// DASHBOARD VIEW
// ─────────────────────────────────────────────
function DashboardView({ entries, stats }) {
  if (!stats) return <Empty />;
  const providerPie = Object.entries(stats.providerCO2).map(([name, value]) => ({ name, value: +value.toFixed(3) }));
  const servicePie = Object.entries(stats.serviceCO2).map(([name, value]) => ({ name, value: +value.toFixed(3) }));
  const PIE_COLORS = ["#3dba52", "#e8a030", "#4a9edd", "#e05050", "#a78bfa"];

  return (
    <div className="fade-up" style={S.page}>
      {/* Alerts */}
      {stats.alerts.map((a, i) => <Alert key={i} alert={a} />)}

      {/* Title row */}
      <div style={S.titleRow}>
        <div>
          <h1 style={S.pageTitle}>Carbon Overview</h1>
          <p style={S.pageSub}>{stats.totalEntries} records · 30-day window</p>
        </div>
        <div style={S.scoreChip}>
          <ScoreRing score={stats.avgGreenScore} size={72} />
          <div style={{ marginLeft: 12 }}>
            <div style={S.scoreLabel}>Green Score</div>
            <div style={S.scoreNum}>{stats.avgGreenScore}<span style={S.scoreMax}>/100</span></div>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={S.kpiGrid}>
        <KPI icon="💨" label="Total CO₂" value={stats.totalCO2} unit="kg" sub={`${stats.avgDailyCO2} kg/day`} accent="#e05050" />
        <KPI icon="⚡" label="Energy Used" value={stats.totalEnergy} unit="kWh" sub={`${stats.avgDailyEnergy} kWh/day`} accent="#e8a030" />
        <KPI icon="💰" label="Est. Cost" value={`$${stats.totalCost}`} unit="USD" sub={`$${(stats.totalCost/30).toFixed(2)}/day`} accent="#4a9edd" />
        <KPI icon="🌐" label="Data Transfer" value={stats.totalTransfer} unit="GB" sub={`${stats.avgDailyTransfer} GB/day`} accent="#3dba52" />
        <KPI icon="🖥️" label="Compute Hours" value={stats.totalCompute} unit="hrs" sub={`${(stats.totalCompute/30).toFixed(1)} hrs/day`} accent="#a78bfa" />
        <KPI icon="📍" label="Top Region" value={REGION_NAMES[stats.topRegion]?.split(" ")[0] || stats.topRegion} unit="" sub={`${GRID_INTENSITY[stats.topRegion]} kgCO₂/kWh`} accent="#e8a030" />
      </div>

      {/* Charts row 1 */}
      <div style={S.chartGrid2}>
        <ChartCard title="CO₂ Emissions — Daily (kg)" desc="Total carbon output per day">
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={stats.trends}>
              <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#e05050" stopOpacity={0.3}/><stop offset="95%" stopColor="#e05050" stopOpacity={0}/></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e2e20" />
              <XAxis dataKey="label" tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
              <YAxis tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
              <Tooltip contentStyle={{ background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 8, fontFamily: "monospace", fontSize: 12 }} />
              <Area type="monotone" dataKey="co2Kg" stroke="#e05050" strokeWidth={2} fill="url(#g1)" dot={false} name="CO₂ (kg)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Green Score Trend" desc="Daily efficiency score (0–100)">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={stats.trends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e2e20" />
              <XAxis dataKey="label" tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
              <YAxis domain={[0, 100]} tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
              <Tooltip contentStyle={{ background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 8, fontFamily: "monospace", fontSize: 12 }} />
              <Line type="monotone" dataKey="greenScore" stroke="#3dba52" strokeWidth={2.5} dot={false} name="Green Score" />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Charts row 2 */}
      <div style={S.chartGrid2}>
        <ChartCard title="Energy Consumption — Daily (kWh)" desc="Electrical energy across all services">
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={stats.trends}>
              <defs><linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#e8a030" stopOpacity={0.3}/><stop offset="95%" stopColor="#e8a030" stopOpacity={0}/></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e2e20" />
              <XAxis dataKey="label" tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
              <YAxis tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
              <Tooltip contentStyle={{ background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 8, fontFamily: "monospace", fontSize: 12 }} />
              <Area type="monotone" dataKey="energyKWh" stroke="#e8a030" strokeWidth={2} fill="url(#g2)" dot={false} name="Energy (kWh)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Daily Cloud Cost (USD)" desc="Estimated spend at on-demand rates">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={stats.trends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e2e20" />
              <XAxis dataKey="label" tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
              <YAxis tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
              <Tooltip contentStyle={{ background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 8, fontFamily: "monospace", fontSize: 12 }} />
              <Bar dataKey="costUSD" fill="#4a9edd" opacity={0.8} radius={[3, 3, 0, 0]} name="Cost (USD)" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Pie charts */}
      <div style={S.chartGrid2}>
        <ChartCard title="CO₂ by Provider" desc="Emissions breakdown across cloud providers">
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <ResponsiveContainer width={160} height={160}>
              <PieChart>
                <Pie data={providerPie} cx="50%" cy="50%" innerRadius={45} outerRadius={70} dataKey="value" stroke="none">
                  {providerPie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 8, fontFamily: "monospace", fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ flex: 1 }}>
              {providerPie.map((p, i) => {
                const total = providerPie.reduce((s, x) => s + x.value, 0);
                const pct = total > 0 ? ((p.value / total) * 100).toFixed(1) : 0;
                return (
                  <div key={p.name} style={S.pieLegRow}>
                    <span style={{ ...S.pieDot, background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    <span style={S.pieName}>{p.name}</span>
                    <span style={S.pieVal}>{p.value.toFixed(2)} kg</span>
                    <span style={S.piePct}>{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </ChartCard>

        <ChartCard title="CO₂ by Service" desc="Which service type emits the most">
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <ResponsiveContainer width={160} height={160}>
              <PieChart>
                <Pie data={servicePie} cx="50%" cy="50%" innerRadius={45} outerRadius={70} dataKey="value" stroke="none">
                  {servicePie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 8, fontFamily: "monospace", fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ flex: 1 }}>
              {servicePie.map((p, i) => {
                const total = servicePie.reduce((s, x) => s + x.value, 0);
                const pct = total > 0 ? ((p.value / total) * 100).toFixed(1) : 0;
                return (
                  <div key={p.name} style={S.pieLegRow}>
                    <span style={{ ...S.pieDot, background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    <span style={S.pieName}>{p.name}</span>
                    <span style={S.pieVal}>{p.value.toFixed(2)} kg</span>
                    <span style={S.piePct}>{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </ChartCard>
      </div>

      {/* Region intensity table */}
      <div style={S.card}>
        <div style={S.cardHead}>
          <h3 style={S.cardTitle}>Region Carbon Intensity Reference</h3>
          <span style={S.cardSub}>kgCO₂ per kWh — lower is cleaner</span>
        </div>
        <div style={S.regionGrid}>
          {Object.entries(GRID_INTENSITY).sort(([,a],[,b]) => a - b).map(([region, gi]) => {
            const pct = (gi / 0.708) * 100;
            const isTop = region === stats.topRegion;
            return (
              <div key={region} style={{ ...S.regionRow, ...(isTop ? S.regionRowActive : {}) }}>
                <div style={S.regionName}>{isTop && <span style={S.regionPin}>📍 </span>}{REGION_NAMES[region] || region}</div>
                <div style={S.regionCode}>{region}</div>
                <div style={S.regionBar}>
                  <div style={{ ...S.regionFill, width: `${pct}%`, background: gi < 0.15 ? "#3dba52" : gi < 0.35 ? "#e8a030" : "#e05050" }} />
                </div>
                <div style={{ ...S.regionGI, color: gi < 0.15 ? "#3dba52" : gi < 0.35 ? "#e8a030" : "#e05050" }}>{gi}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// LOG USAGE VIEW
// ─────────────────────────────────────────────
function LogView({ onAdd }) {
  const [form, setForm] = useState({
    provider: "AWS", region: "us-east-1", service: "Compute",
    instanceType: "t3.medium", computeHours: "", storageGB: "", dataTransferGB: "",
  });
  const [preview, setPreview] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  const regionsByProvider = {
    AWS: ["us-east-1","us-east-2","us-west-1","us-west-2","eu-west-1","eu-west-2","eu-central-1","eu-north-1","ap-southeast-1","ap-northeast-1","ap-south-1","sa-east-1","ca-central-1"],
    GCP: ["us-east-1","eu-central-1","ap-southeast-1","us-west-2"],
    Azure: ["us-east-2","eu-west-2","ap-northeast-1","us-west-1"],
    DigitalOcean: ["us-east-1","eu-west-1","ap-southeast-1"],
    Other: ["us-east-1","eu-west-1"],
  };

  const set = (k, v) => {
    const next = { ...form, [k]: v };
    if (k === "provider") next.region = regionsByProvider[v][0];
    setForm(next);
    setPreview(null);
  };

  const calcPreview = () => {
    const h = +form.computeHours || 0, s = +form.storageGB || 0, t = +form.dataTransferGB || 0;
    const co2Kg = calcCO2({ computeHours: h, storageGB: s, dataTransferGB: t, instanceType: form.instanceType, provider: form.provider, region: form.region });
    const energyKWh = calcEnergy(h, form.instanceType, form.provider);
    const costUSD = calcCost(h, s, t);
    const greenScore = calcGreenScore({ region: form.region, provider: form.provider, co2Kg, computeHours: h, dataTransferGB: t });
    setPreview({ co2Kg: +co2Kg.toFixed(4), energyKWh: +energyKWh.toFixed(4), costUSD: +costUSD.toFixed(4), greenScore });
  };

  const submit = () => {
    if (!preview) return;
    const entry = {
      id: `manual-${Date.now()}`,
      ...form,
      computeHours: +form.computeHours || 0,
      storageGB: +form.storageGB || 0,
      dataTransferGB: +form.dataTransferGB || 0,
      ...preview,
      recordedAt: new Date().toISOString(),
    };
    setSubmitted(true);
    setTimeout(() => { onAdd(entry); setSubmitted(false); }, 800);
  };

  const Field = ({ label, name, type = "number", options }) => (
    <div style={S.field}>
      <label style={S.label}>{label}</label>
      {options ? (
        <select value={form[name]} onChange={e => set(name, e.target.value)} style={S.select}>
          {options.map(o => <option key={o.value || o} value={o.value || o}>{o.label || o}</option>)}
        </select>
      ) : (
        <input type={type} value={form[name]} onChange={e => set(name, e.target.value)} placeholder="0" style={S.input} />
      )}
    </div>
  );

  return (
    <div className="fade-up" style={S.page}>
      <div style={S.titleRow}>
        <div><h1 style={S.pageTitle}>Log Cloud Usage</h1><p style={S.pageSub}>Enter your cloud resource consumption to calculate carbon emissions</p></div>
      </div>
      <div style={S.logGrid}>
        <div style={S.card}>
          <div style={S.cardHead}><h3 style={S.cardTitle}>Resource Details</h3></div>
          <div style={S.formGrid}>
            <Field label="Cloud Provider" name="provider" options={["AWS","GCP","Azure","DigitalOcean","Other"]} />
            <Field label="Region" name="region" options={(regionsByProvider[form.provider] || []).map(r => ({ value: r, label: `${r} — ${GRID_INTENSITY[r] || "?"} kgCO₂/kWh` }))} />
            <Field label="Service Type" name="service" options={["Compute","Storage","Database","Networking","ML/AI","Other"]} />
            <Field label="Instance Type" name="instanceType" options={Object.keys(INSTANCE_WATTAGE)} />
            <Field label="Compute Hours" name="computeHours" />
            <Field label="Storage (GB)" name="storageGB" />
            <Field label="Data Transfer (GB)" name="dataTransferGB" />
          </div>
          <div style={S.btnRow}>
            <button onClick={calcPreview} style={S.btnSecondary}>⚡ Calculate Preview</button>
            <button onClick={submit} disabled={!preview || submitted} style={{ ...S.btnPrimary, ...((!preview || submitted) ? S.btnDisabled : {}) }}>
              {submitted ? "✓ Logged!" : "⊕ Log Entry"}
            </button>
          </div>
        </div>

        {preview ? (
          <div style={S.previewCard} className="fade-up">
            <div style={S.cardHead}><h3 style={S.cardTitle}>Emission Preview</h3><span style={S.cardSub}>Calculated from your inputs</span></div>
            <div style={{ display: "flex", justifyContent: "center", padding: "16px 0" }}>
              <ScoreRing score={preview.greenScore} size={100} />
            </div>
            <div style={S.previewGrid}>
              <PreviewStat icon="💨" label="CO₂ Emissions" value={preview.co2Kg} unit="kg" color="#e05050" />
              <PreviewStat icon="⚡" label="Energy Used" value={preview.energyKWh} unit="kWh" color="#e8a030" />
              <PreviewStat icon="💰" label="Est. Cost" value={`$${preview.costUSD}`} unit="USD" color="#4a9edd" />
              <PreviewStat icon="🌿" label="Green Score" value={preview.greenScore} unit="/ 100" color="#3dba52" />
            </div>
            <div style={S.regionInfo}>
              <span style={S.regionInfoLabel}>Region Grid Intensity</span>
              <span style={{ ...S.regionInfoVal, color: (GRID_INTENSITY[form.region] || 0.4) < 0.15 ? "#3dba52" : (GRID_INTENSITY[form.region] || 0.4) < 0.35 ? "#e8a030" : "#e05050" }}>
                {GRID_INTENSITY[form.region] || "?"} kgCO₂/kWh
              </span>
            </div>
            <div style={S.equivalences}>
              <div style={S.equivItem}>🚗 <strong>{(preview.co2Kg / 0.21).toFixed(1)} km</strong> driven</div>
              <div style={S.equivItem}>🌳 <strong>{(preview.co2Kg / 21.77).toFixed(4)} trees</strong>/year absorbed</div>
              <div style={S.equivItem}>💡 <strong>{(preview.energyKWh * 1000 / 10).toFixed(0)} hrs</strong> of LED lighting</div>
            </div>
          </div>
        ) : (
          <div style={{ ...S.card, display: "flex", alignItems: "center", justifyContent: "center", minHeight: 300 }}>
            <div style={{ textAlign: "center", color: "var(--text-3)" }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}>🌿</div>
              <div style={{ fontFamily: "monospace", fontSize: 13 }}>Fill in the form and click<br/>"Calculate Preview" to see emissions</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// SIMULATE VIEW
// ─────────────────────────────────────────────
function SimulateView({ stats }) {
  const [fromRegion, setFromRegion] = useState(stats?.topRegion || "us-east-1");
  const [toRegion, setToRegion] = useState("eu-north-1");
  const [compute, setCompute] = useState(100);
  const [storage, setStorage] = useState(500);
  const [transfer, setTransfer] = useState(50);
  const [result, setResult] = useState(null);

  const run = () => {
    const params = { computeHours: +compute, storageGB: +storage, dataTransferGB: +transfer, instanceType: "t3.medium", provider: "AWS" };
    const currentCO2 = calcCO2({ ...params, region: fromRegion });
    const targetCO2 = calcCO2({ ...params, region: toRegion });
    const currentScore = calcGreenScore({ ...params, region: fromRegion, co2Kg: currentCO2 });
    const targetScore = calcGreenScore({ ...params, region: toRegion, co2Kg: targetCO2 });
    const savingKg = currentCO2 - targetCO2;
    const savingPct = currentCO2 > 0 ? (savingKg / currentCO2) * 100 : 0;
    setResult({ currentCO2: +currentCO2.toFixed(4), targetCO2: +targetCO2.toFixed(4), currentScore, targetScore, savingKg: +savingKg.toFixed(4), savingPct: +savingPct.toFixed(1), trees: +(savingKg / 21.77).toFixed(3), carKm: +(savingKg / 0.21).toFixed(1) });
  };

  useEffect(() => { run(); }, [fromRegion, toRegion, compute, storage, transfer]);

  const allRegions = Object.entries(GRID_INTENSITY).sort(([,a],[,b]) => a - b);

  return (
    <div className="fade-up" style={S.page}>
      <div style={S.titleRow}><div><h1 style={S.pageTitle}>Region Simulator</h1><p style={S.pageSub}>Compare carbon emissions between cloud regions before migrating</p></div></div>
      <div style={S.simGrid}>
        <div style={S.card}>
          <div style={S.cardHead}><h3 style={S.cardTitle}>Simulation Inputs</h3></div>
          <div style={S.formGrid}>
            <div style={S.field}>
              <label style={S.label}>Current Region (FROM)</label>
              <select value={fromRegion} onChange={e => setFromRegion(e.target.value)} style={S.select}>
                {allRegions.map(([r, gi]) => <option key={r} value={r}>{r} — {gi} kgCO₂/kWh</option>)}
              </select>
            </div>
            <div style={S.field}>
              <label style={S.label}>Target Region (TO)</label>
              <select value={toRegion} onChange={e => setToRegion(e.target.value)} style={S.select}>
                {allRegions.map(([r, gi]) => <option key={r} value={r}>{r} — {gi} kgCO₂/kWh</option>)}
              </select>
            </div>
            <div style={S.field}>
              <label style={S.label}>Compute Hours</label>
              <input type="number" value={compute} onChange={e => setCompute(e.target.value)} style={S.input} />
            </div>
            <div style={S.field}>
              <label style={S.label}>Storage (GB)</label>
              <input type="number" value={storage} onChange={e => setStorage(e.target.value)} style={S.input} />
            </div>
            <div style={S.field}>
              <label style={S.label}>Data Transfer (GB)</label>
              <input type="number" value={transfer} onChange={e => setTransfer(e.target.value)} style={S.input} />
            </div>
          </div>
        </div>

        {result && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={S.simCompare}>
              <div style={S.simSide}>
                <div style={S.simRegionLabel}>CURRENT</div>
                <div style={S.simRegionName}>{REGION_NAMES[fromRegion] || fromRegion}</div>
                <div style={S.simRegionCode}>{fromRegion}</div>
                <div style={{ ...S.simCO2, color: "#e05050" }}>{result.currentCO2} kg</div>
                <div style={S.simCO2Sub}>CO₂ emissions</div>
                <ScoreRing score={result.currentScore} size={60} />
              </div>
              <div style={S.simArrow}>→</div>
              <div style={S.simSide}>
                <div style={{ ...S.simRegionLabel, color: "#3dba52" }}>TARGET</div>
                <div style={S.simRegionName}>{REGION_NAMES[toRegion] || toRegion}</div>
                <div style={S.simRegionCode}>{toRegion}</div>
                <div style={{ ...S.simCO2, color: result.savingKg > 0 ? "#3dba52" : "#e05050" }}>{result.targetCO2} kg</div>
                <div style={S.simCO2Sub}>CO₂ emissions</div>
                <ScoreRing score={result.targetScore} size={60} />
              </div>
            </div>

            <div style={{ ...S.card, background: result.savingKg > 0 ? "rgba(61,186,82,0.08)" : "rgba(224,80,80,0.08)", borderColor: result.savingKg > 0 ? "#3dba5240" : "#e0505040" }}>
              <div style={S.cardHead}><h3 style={S.cardTitle}>{result.savingKg > 0 ? "✅ Potential Savings" : "⚠️ Higher Emissions in Target"}</h3></div>
              <div style={S.savingsGrid}>
                <div style={S.savingsStat}><span style={{ ...S.savingsNum, color: result.savingKg > 0 ? "#3dba52" : "#e05050" }}>{result.savingPct > 0 ? "-" : "+"}{Math.abs(result.savingPct)}%</span><span style={S.savingsSub}>CO₂ change</span></div>
                <div style={S.savingsStat}><span style={{ ...S.savingsNum, color: "#e8a030" }}>{Math.abs(result.savingKg)} kg</span><span style={S.savingsSub}>CO₂ {result.savingKg > 0 ? "saved" : "added"}</span></div>
                <div style={S.savingsStat}><span style={{ ...S.savingsNum, color: "#3dba52" }}>{result.trees}</span><span style={S.savingsSub}>🌳 trees/yr equiv.</span></div>
                <div style={S.savingsStat}><span style={{ ...S.savingsNum, color: "#4a9edd" }}>{result.carKm}</span><span style={S.savingsSub}>🚗 km equiv.</span></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Region intensity chart */}
      <div style={S.card}>
        <div style={S.cardHead}><h3 style={S.cardTitle}>All Regions — Carbon Intensity</h3><span style={S.cardSub}>kgCO₂/kWh (lower = cleaner)</span></div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={allRegions.map(([r, gi]) => ({ region: r.replace("ap-","").replace("us-","").replace("eu-",""), gi, full: r }))}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e2e20" />
            <XAxis dataKey="region" tick={{ fill: "#4d6450", fontSize: 9, fontFamily: "monospace" }} />
            <YAxis tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} />
            <Tooltip formatter={(v, n, p) => [v + " kgCO₂/kWh", p.payload.full]} contentStyle={{ background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 8, fontFamily: "monospace", fontSize: 12 }} />
            <Bar dataKey="gi" radius={[4, 4, 0, 0]} name="Grid Intensity">
              {allRegions.map(([r, gi], i) => <Cell key={r} fill={gi < 0.15 ? "#3dba52" : gi < 0.35 ? "#e8a030" : "#e05050"} opacity={r === fromRegion || r === toRegion ? 1 : 0.6} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// OPTIMIZE VIEW
// ─────────────────────────────────────────────
function OptimizeView({ stats }) {
  const [expanded, setExpanded] = useState(null);
  if (!stats) return <Empty />;
  const recs = generateRecommendations(stats);
  const priorityColor = { high: "#e05050", medium: "#e8a030", low: "#3dba52" };

  return (
    <div className="fade-up" style={S.page}>
      <div style={S.titleRow}><div><h1 style={S.pageTitle}>Optimization Engine</h1><p style={S.pageSub}>AI-powered recommendations to reduce your carbon footprint</p></div>
        <div style={S.scoreChip}><ScoreRing score={stats.avgGreenScore} size={72} /><div style={{ marginLeft: 12 }}><div style={S.scoreLabel}>Current Score</div><div style={S.scoreNum}>{stats.avgGreenScore}<span style={S.scoreMax}>/100</span></div></div></div>
      </div>

      {stats.alerts.length > 0 && stats.alerts.map((a, i) => <Alert key={i} alert={a} />)}

      <div style={S.recList}>
        {recs.map((rec, i) => (
          <div key={rec.id} className="fade-up" style={{ ...S.recCard, animationDelay: `${i * 0.06}s` }}>
            <div style={S.recTop} onClick={() => setExpanded(expanded === rec.id ? null : rec.id)}>
              <div style={S.recLeft}>
                <span style={S.recIcon}>{rec.icon}</span>
                <div>
                  <div style={S.recTitle}>{rec.title}</div>
                  <div style={S.recMeta}>
                    <span style={{ ...S.recPriority, color: priorityColor[rec.priority], borderColor: priorityColor[rec.priority] + "40", background: priorityColor[rec.priority] + "10" }}>{rec.priority}</span>
                    <span style={S.recCategory}>{rec.category}</span>
                    <span style={S.recDiff}>{rec.difficulty}</span>
                  </div>
                </div>
              </div>
              <div style={S.recRight}>
                <div style={S.recSaving}>
                  <span style={S.recSavingNum}>↓{rec.saving}%</span>
                  <span style={S.recSavingSub}>est. saving</span>
                </div>
                <span style={{ color: "var(--text-3)", fontSize: 18, marginLeft: 12 }}>{expanded === rec.id ? "▲" : "▼"}</span>
              </div>
            </div>
            {expanded === rec.id && (
              <div style={S.recBody} className="fade-up">
                <p style={S.recDesc}>{rec.desc}</p>
                <div style={S.recActions}>
                  <button style={S.recBtn}>📚 Learn More</button>
                  <button style={S.recBtn}>✓ Mark Done</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Savings potential chart */}
      <div style={S.card}>
        <div style={S.cardHead}><h3 style={S.cardTitle}>Savings Potential by Action</h3><span style={S.cardSub}>Estimated % CO₂ reduction</span></div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={recs.map(r => ({ name: r.title.split(" ").slice(0, 3).join(" "), saving: r.saving, priority: r.priority }))} layout="vertical">
            <CartesianGrid strokeDasharray="3 3" stroke="#1e2e20" />
            <XAxis type="number" domain={[0, 100]} tick={{ fill: "#4d6450", fontSize: 10, fontFamily: "monospace" }} unit="%" />
            <YAxis type="category" dataKey="name" tick={{ fill: "#8fa890", fontSize: 10, fontFamily: "monospace" }} width={130} />
            <Tooltip formatter={v => [v + "%", "Est. Saving"]} contentStyle={{ background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 8, fontFamily: "monospace", fontSize: 12 }} />
            <Bar dataKey="saving" radius={[0, 4, 4, 0]}>
              {recs.map(r => <Cell key={r.id} fill={r.priority === "high" ? "#e05050" : r.priority === "medium" ? "#e8a030" : "#3dba52"} opacity={0.85} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// HISTORY VIEW
// ─────────────────────────────────────────────
function HistoryView({ entries, onDelete }) {
  const [filter, setFilter] = useState("");
  const [sortBy, setSortBy] = useState("recordedAt");
  const sorted = [...entries]
    .filter(e => !filter || e.provider === filter || e.region === filter || e.service === filter)
    .sort((a, b) => sortBy === "co2Kg" ? b.co2Kg - a.co2Kg : new Date(b.recordedAt) - new Date(a.recordedAt))
    .slice(0, 50);

  return (
    <div className="fade-up" style={S.page}>
      <div style={S.titleRow}>
        <div><h1 style={S.pageTitle}>Usage History</h1><p style={S.pageSub}>All recorded cloud usage entries</p></div>
        <div style={{ display: "flex", gap: 10 }}>
          <select value={filter} onChange={e => setFilter(e.target.value)} style={{ ...S.select, minWidth: 140 }}>
            <option value="">All providers</option>
            {["AWS","GCP","Azure","DigitalOcean","Other"].map(p => <option key={p}>{p}</option>)}
          </select>
          <select value={sortBy} onChange={e => setSortBy(e.target.value)} style={{ ...S.select, minWidth: 140 }}>
            <option value="recordedAt">Sort: Recent</option>
            <option value="co2Kg">Sort: Highest CO₂</option>
          </select>
        </div>
      </div>
      <div style={S.card}>
        <div style={{ overflowX: "auto" }}>
          <table style={S.table}>
            <thead>
              <tr>{["Date","Provider","Region","Service","Instance","Compute h","CO₂ kg","Energy kWh","Score",""].map(h => <th key={h} style={S.th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {sorted.map(e => (
                <tr key={e.id} style={S.tr}>
                  <td style={{ ...S.td, fontFamily: "monospace", fontSize: 11 }}>{e.recordedAt.slice(0, 10)}</td>
                  <td style={S.td}><span style={{ ...S.provBadge, background: e.provider === "AWS" ? "#e8a03015" : e.provider === "GCP" ? "#4a9edd15" : "#a78bfa15", color: e.provider === "AWS" ? "#e8a030" : e.provider === "GCP" ? "#4a9edd" : "#a78bfa", border: `1px solid ${e.provider === "AWS" ? "#e8a03040" : e.provider === "GCP" ? "#4a9edd40" : "#a78bfa40"}` }}>{e.provider}</span></td>
                  <td style={{ ...S.td, fontFamily: "monospace", fontSize: 11 }}>{e.region}</td>
                  <td style={S.td}>{e.service}</td>
                  <td style={{ ...S.td, fontFamily: "monospace", fontSize: 11 }}>{e.instanceType}</td>
                  <td style={{ ...S.td, fontFamily: "monospace" }}>{e.computeHours}</td>
                  <td style={{ ...S.td, fontFamily: "monospace", color: e.co2Kg > 1 ? "#e05050" : e.co2Kg > 0.3 ? "#e8a030" : "#3dba52" }}>{e.co2Kg}</td>
                  <td style={{ ...S.td, fontFamily: "monospace" }}>{e.energyKWh}</td>
                  <td style={S.td}><ScorePill score={e.greenScore} /></td>
                  <td style={S.td}><button onClick={() => onDelete(e.id)} style={S.delBtn}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding: "12px 16px", borderTop: "1px solid var(--border)", fontFamily: "monospace", fontSize: 11, color: "var(--text-3)" }}>
          Showing {sorted.length} of {entries.length} entries
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// SHARED UI COMPONENTS
// ─────────────────────────────────────────────

function ScoreRing({ score, size = 80 }) {
  const r = (size / 2) - 8;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  const color = score >= 70 ? "#3dba52" : score >= 45 ? "#e8a030" : "#e05050";
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#1e2e20" strokeWidth={6} />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={6} strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round" style={{ transition: "stroke-dashoffset 1s ease" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontFamily: "monospace", fontWeight: 700, fontSize: size * 0.22, color, lineHeight: 1 }}>{score}</span>
      </div>
    </div>
  );
}

function ScorePill({ score }) {
  const color = score >= 70 ? "#3dba52" : score >= 45 ? "#e8a030" : "#e05050";
  return <span style={{ fontFamily: "monospace", fontSize: 12, color, background: color + "15", border: `1px solid ${color}30`, borderRadius: 4, padding: "2px 7px" }}>{score}</span>;
}

function KPI({ icon, label, value, unit, sub, accent }) {
  return (
    <div style={{ ...S.kpi, background: accent + "0d", borderColor: accent + "30" }}>
      <div style={S.kpiTop}><span style={S.kpiIcon}>{icon}</span><span style={S.kpiLabel}>{label}</span></div>
      <div style={S.kpiVal}><span style={{ ...S.kpiNum, color: accent }}>{value}</span><span style={S.kpiUnit}>{unit}</span></div>
      <div style={S.kpiSub}>{sub}</div>
    </div>
  );
}

function ChartCard({ title, desc, children }) {
  return (
    <div style={S.card}>
      <div style={S.cardHead}><h3 style={S.cardTitle}>{title}</h3><span style={S.cardSub}>{desc}</span></div>
      {children}
    </div>
  );
}

function Alert({ alert }) {
  const bg = alert.type === "danger" ? "rgba(224,80,80,0.08)" : "rgba(232,160,48,0.08)";
  const border = alert.type === "danger" ? "#e0505040" : "#e8a03040";
  const color = alert.type === "danger" ? "#e05050" : "#e8a030";
  const icon = alert.type === "danger" ? "🚨" : "⚠️";
  return (
    <div style={{ ...S.alert, background: bg, borderColor: border, animation: "pulseGlow 3s ease infinite" }}>
      <span style={{ fontSize: 16 }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <div style={{ color, fontWeight: 600, fontSize: 13 }}>{alert.metric} Threshold Exceeded</div>
        <div style={{ color: "var(--text-2)", fontSize: 12, marginTop: 2 }}>{alert.msg}</div>
        <div style={{ color: "var(--text-3)", fontSize: 11, marginTop: 3 }}>→ {alert.action}</div>
      </div>
    </div>
  );
}

function PreviewStat({ icon, label, value, unit, color }) {
  return (
    <div style={{ background: color + "10", borderRadius: 8, padding: "12px 14px", border: `1px solid ${color}30` }}>
      <div style={{ fontSize: 11, color: "var(--text-3)", fontFamily: "monospace", marginBottom: 4 }}>{icon} {label}</div>
      <div style={{ fontFamily: "monospace", fontWeight: 700, color, fontSize: 20 }}>{value} <span style={{ fontSize: 12, fontWeight: 400, color: "var(--text-2)" }}>{unit}</span></div>
    </div>
  );
}

function Empty() {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 400, gap: 16 }}>
      <div style={{ fontSize: 52 }}>🌿</div>
      <h2 style={{ color: "var(--text-1)" }}>No data yet</h2>
      <p style={{ color: "var(--text-2)" }}>Use the Log Usage tab to add your first cloud usage entry.</p>
    </div>
  );
}

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const S = {
  app: { minHeight: "100vh", display: "flex", flexDirection: "column", background: "#0a0f0a", color: "#e8f0e9", fontFamily: "'DM Sans', sans-serif" },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 28px", height: 62, background: "#0f1710", borderBottom: "1px solid #2a3d2c", position: "sticky", top: 0, zIndex: 100 },
  logo: { display: "flex", alignItems: "center", gap: 10 },
  logoLeaf: { fontSize: 22 },
  logoWord: { fontFamily: "monospace", fontSize: 18, color: "#5eea73", letterSpacing: "-0.5px" },
  badge: { fontSize: 9, fontFamily: "monospace", color: "#3dba52", border: "1px solid #2d7a3a", borderRadius: 3, padding: "1px 5px", letterSpacing: "1px" },
  nav: { display: "flex", gap: 3 },
  navBtn: { display: "flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 7, background: "transparent", color: "#8fa890", fontSize: 13, fontWeight: 500, transition: "all 0.15s", border: "1px solid transparent", cursor: "pointer" },
  navActive: { background: "#1e2e20", color: "#5eea73", border: "1px solid #3a6e3e" },
  navIcon: { fontSize: 14, color: "#3dba52" },
  pulse: { display: "flex", alignItems: "center", gap: 7 },
  dot: { width: 7, height: 7, borderRadius: "50%", background: "#3dba52", boxShadow: "0 0 8px #3dba52", display: "block" },
  live: { color: "#4d6450", fontSize: 11, fontFamily: "monospace", letterSpacing: "0.1em" },
  main: { flex: 1, padding: "24px 28px", maxWidth: 1380, width: "100%", margin: "0 auto" },
  footer: { padding: "12px 28px", borderTop: "1px solid #2a3d2c", textAlign: "center" },
  footerText: { fontFamily: "monospace", fontSize: 10, color: "#4d6450" },

  page: { display: "flex", flexDirection: "column", gap: 22 },
  titleRow: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 },
  pageTitle: { fontSize: 22, fontWeight: 600, color: "#e8f0e9", letterSpacing: "-0.3px" },
  pageSub: { color: "#4d6450", fontFamily: "monospace", fontSize: 11, marginTop: 4 },

  kpiGrid: { display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 14 },
  kpi: { borderRadius: 10, border: "1px solid", padding: "14px 16px", display: "flex", flexDirection: "column", gap: 6 },
  kpiTop: { display: "flex", alignItems: "center", gap: 7 },
  kpiIcon: { fontSize: 16 },
  kpiLabel: { fontSize: 10, color: "#4d6450", fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.07em" },
  kpiVal: { display: "flex", alignItems: "baseline", gap: 5 },
  kpiNum: { fontSize: 22, fontWeight: 700, fontFamily: "monospace", letterSpacing: "-1px" },
  kpiUnit: { fontSize: 11, color: "#4d6450", fontFamily: "monospace" },
  kpiSub: { fontSize: 10, color: "#4d6450", fontFamily: "monospace" },

  chartGrid2: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 },
  card: { background: "#0f1710", borderRadius: 12, border: "1px solid #2a3d2c", padding: "18px 20px" },
  cardHead: { marginBottom: 14, display: "flex", alignItems: "baseline", gap: 10 },
  cardTitle: { fontSize: 14, fontWeight: 600, color: "#e8f0e9" },
  cardSub: { fontSize: 11, color: "#4d6450", fontFamily: "monospace" },

  scoreChip: { display: "flex", alignItems: "center", background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 12, padding: "12px 20px" },
  scoreLabel: { fontSize: 10, color: "#4d6450", fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.08em" },
  scoreNum: { fontSize: 30, fontWeight: 700, fontFamily: "monospace", color: "#5eea73", letterSpacing: "-1px" },
  scoreMax: { fontSize: 14, color: "#4d6450", fontWeight: 400 },

  regionGrid: { display: "flex", flexDirection: "column", gap: 8 },
  regionRow: { display: "grid", gridTemplateColumns: "180px 160px 1fr 80px", alignItems: "center", gap: 12, padding: "8px 12px", borderRadius: 7 },
  regionRowActive: { background: "#162118", border: "1px solid #3a6e3e" },
  regionName: { fontSize: 13, color: "#8fa890" },
  regionPin: {},
  regionCode: { fontSize: 11, fontFamily: "monospace", color: "#4d6450" },
  regionBar: { height: 6, background: "#162118", borderRadius: 3, overflow: "hidden" },
  regionFill: { height: "100%", borderRadius: 3, transition: "width 0.5s ease" },
  regionGI: { fontSize: 12, fontFamily: "monospace", textAlign: "right" },

  alert: { display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 16px", borderRadius: 8, border: "1px solid", marginBottom: 4 },

  pieLegRow: { display: "flex", alignItems: "center", gap: 8, padding: "5px 0", borderBottom: "1px solid #162118" },
  pieDot: { width: 10, height: 10, borderRadius: "50%", flexShrink: 0 },
  pieName: { flex: 1, fontSize: 13, color: "#8fa890" },
  pieVal: { fontSize: 11, fontFamily: "monospace", color: "#e8f0e9" },
  piePct: { fontSize: 11, fontFamily: "monospace", color: "#4d6450", width: 38, textAlign: "right" },

  // Log form
  logGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 },
  formGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 },
  field: { display: "flex", flexDirection: "column", gap: 6 },
  label: { fontSize: 11, color: "#4d6450", fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.07em" },
  input: { background: "#162118", border: "1px solid #2a3d2c", borderRadius: 7, padding: "9px 12px", color: "#e8f0e9", fontSize: 14, outline: "none" },
  select: { background: "#162118", border: "1px solid #2a3d2c", borderRadius: 7, padding: "9px 12px", color: "#e8f0e9", fontSize: 13, outline: "none", cursor: "pointer" },
  btnRow: { display: "flex", gap: 10, marginTop: 20 },
  btnPrimary: { flex: 1, padding: "10px 20px", borderRadius: 8, background: "#2d7a3a", color: "#e8f0e9", fontSize: 14, fontWeight: 600, border: "1px solid #3dba52", cursor: "pointer", transition: "all 0.15s" },
  btnSecondary: { flex: 1, padding: "10px 20px", borderRadius: 8, background: "transparent", color: "#3dba52", fontSize: 14, fontWeight: 500, border: "1px solid #2a3d2c", cursor: "pointer", transition: "all 0.15s" },
  btnDisabled: { opacity: 0.4, cursor: "not-allowed" },

  previewCard: { background: "#0f1710", border: "1px solid #3a6e3e", borderRadius: 12, padding: "18px 20px", boxShadow: "0 0 20px rgba(61,186,82,0.1)" },
  previewGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 },
  regionInfo: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "#162118", borderRadius: 7, marginBottom: 12 },
  regionInfoLabel: { fontSize: 11, color: "#4d6450", fontFamily: "monospace" },
  regionInfoVal: { fontSize: 14, fontFamily: "monospace", fontWeight: 700 },
  equivalences: { display: "flex", gap: 10, flexWrap: "wrap" },
  equivItem: { flex: "1 1 auto", background: "#162118", borderRadius: 7, padding: "8px 12px", fontSize: 12, color: "#8fa890", textAlign: "center" },

  // Simulate
  simGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 },
  simCompare: { display: "flex", alignItems: "center", gap: 0, background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 12, padding: "20px" },
  simSide: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, textAlign: "center" },
  simArrow: { fontSize: 28, color: "#3a6e3e", padding: "0 16px" },
  simRegionLabel: { fontSize: 10, fontFamily: "monospace", letterSpacing: "0.1em", color: "#4d6450" },
  simRegionName: { fontSize: 15, color: "#e8f0e9", fontWeight: 600 },
  simRegionCode: { fontSize: 11, fontFamily: "monospace", color: "#4d6450" },
  simCO2: { fontSize: 24, fontFamily: "monospace", fontWeight: 700, letterSpacing: "-0.5px" },
  simCO2Sub: { fontSize: 11, color: "#4d6450" },
  savingsGrid: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 },
  savingsStat: { display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "12px 8px", background: "#0a0f0a", borderRadius: 8 },
  savingsNum: { fontSize: 22, fontFamily: "monospace", fontWeight: 700 },
  savingsSub: { fontSize: 11, color: "#4d6450", fontFamily: "monospace", textAlign: "center" },

  // Optimize
  recList: { display: "flex", flexDirection: "column", gap: 10 },
  recCard: { background: "#0f1710", border: "1px solid #2a3d2c", borderRadius: 10, overflow: "hidden", transition: "border-color 0.15s" },
  recTop: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", cursor: "pointer" },
  recLeft: { display: "flex", alignItems: "center", gap: 14 },
  recIcon: { fontSize: 22 },
  recTitle: { fontSize: 14, fontWeight: 600, color: "#e8f0e9", marginBottom: 5 },
  recMeta: { display: "flex", gap: 8, alignItems: "center" },
  recPriority: { fontSize: 10, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.08em", border: "1px solid", borderRadius: 4, padding: "2px 7px" },
  recCategory: { fontSize: 11, color: "#4d6450", fontFamily: "monospace" },
  recDiff: { fontSize: 11, color: "#4d6450" },
  recRight: { display: "flex", alignItems: "center" },
  recSaving: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 },
  recSavingNum: { fontSize: 18, fontFamily: "monospace", fontWeight: 700, color: "#3dba52" },
  recSavingSub: { fontSize: 10, color: "#4d6450", fontFamily: "monospace" },
  recBody: { padding: "0 18px 16px 18px", borderTop: "1px solid #162118" },
  recDesc: { color: "#8fa890", fontSize: 13, lineHeight: 1.65, marginTop: 12 },
  recActions: { display: "flex", gap: 10, marginTop: 14 },
  recBtn: { padding: "6px 14px", borderRadius: 6, background: "#162118", color: "#8fa890", fontSize: 12, border: "1px solid #2a3d2c", cursor: "pointer" },

  // History
  table: { width: "100%", borderCollapse: "collapse" },
  th: { textAlign: "left", padding: "10px 12px", fontSize: 10, fontFamily: "monospace", color: "#4d6450", letterSpacing: "0.08em", textTransform: "uppercase", borderBottom: "1px solid #2a3d2c" },
  tr: { borderBottom: "1px solid #162118" },
  td: { padding: "10px 12px", fontSize: 13, color: "#8fa890" },
  provBadge: { fontSize: 11, fontFamily: "monospace", borderRadius: 4, padding: "2px 7px" },
  delBtn: { background: "transparent", color: "#4d6450", border: "1px solid #2a3d2c", borderRadius: 5, width: 26, height: 26, cursor: "pointer", fontSize: 12 },
};

const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0a0f0a; }
  ::-webkit-scrollbar { width: 5px; height: 5px; }
  ::-webkit-scrollbar-track { background: #0a0f0a; }
  ::-webkit-scrollbar-thumb { background: #2a3d2c; border-radius: 3px; }
  @keyframes fadeUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
  .fade-up { animation: fadeUp 0.35s ease forwards; }
  @keyframes pulseGlow { 0%,100% { opacity: 0.9; } 50% { opacity: 1; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  select option { background: #0f1710; }
`;

