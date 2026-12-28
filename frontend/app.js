// =========================================================================
    // 1. STATE, DEDICATED DATABASE REGISTRY & STRICT BIOLOGICAL ALIASES
    // =========================================================================
    const BACKEND_BASE = 'https://tattva20-mfsf-1dx38yvlk-sanketh-poojarys-projects.vercel.app'.replace(/\/+$/, '');
    let activeView = 'discover';
    let authMode = 'login';
    let searchMode = 'direct';
    let newsSource = 'epmc'; // 'epmc' | 'crossref'
    let lastNewsTopic = 'biodiversity genomics microbiology';

    function safeStorageGet(key, fallback = '') {
      try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
    }
    function safeStorageSet(key, val) {
      try { localStorage.setItem(key, val); } catch { /* ignore storage quota/privacy errors */ }
    }
    function safeStorageRemove(key) {
      try { localStorage.removeItem(key); } catch { /* ignore */ }
    }
    function readList(key) {
      try {
        const v = JSON.parse(safeStorageGet(key, '[]') || '[]');
        return Array.isArray(v) ? v : [];
      } catch {
        return [];
      }
    }

    let querySeq = 0;
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (url, opts = {}) => {
      const u = String(url);
      const isApi = u.startsWith('/api/') || (BACKEND_BASE && u.startsWith(BACKEND_BASE));
      const canTimeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function';
      return (!opts.signal && isApi && canTimeout)
        ? nativeFetch(url, { ...opts, signal: AbortSignal.timeout(25000) })
        : nativeFetch(url, opts);
    };

    const storedCredits = Number(safeStorageGet('tattva_credits', '25'));
    let credits = Number.isFinite(storedCredits) ? storedCredits : 25;
    let creditLedger = readList('tattva_ledger');
    let notebook = readList('tattva_notebook_v4');
    let compareSlots = { 1: null, 2: null };
    let lastSequenceReport = null;
    let serverAiReady = false;
    let activeModel = 'gemini-2.5-flash-lite';
    let newsLoaded = false;
    let activeMap = null;
    let cameraStream = null;
    let tfReadyPromise = null;
    let cocoModel = null;
    let mobileNetModel = null;
    const aiCache = new Map();
    const bioChatHistory = [];

    // Dedicated authoritative database per feature
    const DEDICATED_DATABASES = [
      { id: 'col', feature: 'Accepted Species Checklist', db: 'Catalogue of Life (ChecklistBank)', role: 'Authoritative global accepted species nomenclature', ping: 'https://api.checklistbank.org/dataset/3LR/nameusage/search?q=Panthera%20tigris&limit=1' },
      { id: 'gbif', feature: 'Taxonomy Lineage & Global Maps', db: 'GBIF Backbone & Occurrence API', role: 'Kingdom-to-Species backbone + georeferenced coordinates', ping: 'https://api.gbif.org/v1/species/match?name=Panthera%20tigris' },
      { id: 'inat', feature: 'Field Photos & IUCN Status', db: 'iNaturalist Taxa / IUCN Red List', role: 'Research-grade wildlife photography & conservation status', ping: 'https://api.inaturalist.org/v1/taxa?q=Panthera%20tigris&per_page=1' },
      { id: 'ncbi_tax', feature: 'Genetic Taxonomy IDs', db: 'NCBI Taxonomy (Entrez)', role: 'Official NCBI TaxIDs across all domains of life', ping: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=taxonomy&term=562&retmode=json' },
      { id: 'ncbi_gen', feature: 'Microbial Genomes & GC%', db: 'NCBI Datasets v2 Genome API', role: 'Complete reference assemblies, genome length & GC%', ping: 'https://api.ncbi.nlm.nih.gov/datasets/v2/genome/taxon/562/dataset_report?page_size=1' },
      { id: 'mygene', feature: 'Sequence Lab: Gene Function', db: 'MyGene.info v3', role: 'Curated gene symbols, summaries & Gene Ontology (GO)', ping: 'https://mygene.info/v3/query?q=HBB&size=1' },
      { id: 'uniprot', feature: 'Sequence Lab & Microbe Proteins', db: 'UniProtKB Swiss-Prot & Proteomes', role: 'Reviewed protein entries, molecular weight & AlphaFold links', ping: 'https://rest.uniprot.org/uniprotkb/search?query=gene_exact:HBB+AND+organism_id:9606+AND+reviewed:true&size=1&format=json' },
      { id: 'clinvar', feature: 'Sequence Lab: Variant Diseases', db: 'NCBI ClinVar', role: 'Peer-reviewed genetic variant & condition archive', ping: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=clinvar&term=HBB&retmode=json&retmax=1' },
      { id: 'epmc', feature: 'Daily News: Biomedical Papers', db: 'Europe PMC REST API', role: 'Open-access genomics, microbiology & life-science abstracts', ping: 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=genomics&format=json&pageSize=1' },
      { id: 'crossref', feature: 'Daily News: Global Journal DOIs', db: 'Crossref Metadata Registry', role: 'Official DOI registry across global ecology & nature journals', ping: 'https://api.crossref.org/works?query=biodiversity&rows=1' }
    ];

    const COMMON_ALIASES = {
      'cobra': 'Naja naja',
      'indian cobra': 'Naja naja',
      'spectacled cobra': 'Naja naja',
      'king cobra': 'Ophiophagus hannah',
      'viper': 'Daboia russelii',
      'python': 'Python molurus',
      'anaconda': 'Eunectes murinus',
      'tiger': 'Panthera tigris',
      'bengal tiger': 'Panthera tigris',
      'lion': 'Panthera leo',
      'cheetah': 'Acinonyx jubatus',
      'leopard': 'Panthera pardus',
      'jaguar': 'Panthera onca',
      'snow leopard': 'Panthera uncia',
      'panther': 'Panthera pardus',
      'wolf': 'Canis lupus',
      'fox': 'Vulpes vulpes',
      'elephant': 'Elephas maximus',
      'indian elephant': 'Elephas maximus',
      'african elephant': 'Loxodonta africana',
      'cow': 'Bos taurus',
      'cattle': 'Bos taurus',
      'buffalo': 'Bubalus bubalis',
      'horse': 'Equus caballus',
      'dog': 'Canis lupus familiaris',
      'cat': 'Felis catus',
      'sheep': 'Ovis aries',
      'goat': 'Capra hircus',
      'deer': 'Axis axis',
      'bear': 'Ursus arctos',
      'panda': 'Ailuropoda melanoleuca',
      'giraffe': 'Giraffa camelopardalis',
      'zebra': 'Equus quagga',
      'peacock': 'Pavo cristatus',
      'eagle': 'Aquila chrysaetos',
      'crow': 'Corvus splendens',
      'sparrow': 'Passer domesticus',
      'owl': 'Bubo bubo',
      'parrot': 'Psittacula krameri',
      'penguin': 'Aptenodytes forsteri',
      'dolphin': 'Tursiops truncatus',
      'whale': 'Balaenoptera musculus',
      'shark': 'Carcharodon carcharias',
      'goldfish': 'Carassius auratus',
      'clownfish': 'Amphiprion ocellaris',
      'salmon': 'Salmo salar',
      'frog': 'Rana temporaria',
      'crocodile': 'Crocodylus palustris',
      'turtle': 'Chelonia mydas',
      'butterfly': 'Danaus plexippus',
      'honeybee': 'Apis mellifera',
      'bee': 'Apis mellifera',
      'ant': 'Formica rufa',
      'spider': 'Araneus diadematus',
      'lotus': 'Nelumbo nucifera',
      'neem': 'Azadirachta indica',
      'tulsi': 'Ocimum tenuiflorum',
      'banyan': 'Ficus benghalensis',
      'peepal': 'Ficus religiosa',
      'mango': 'Mangifera indica',
      'banana': 'Musa acuminata',
      'coconut': 'Cocos nucifera',
      'rose': 'Rosa',
      'dog rose': 'Rosa canina',
      'sunflower': 'Helianthus annuus',
      'oak': 'Quercus robur',
      'pine': 'Pinus sylvestris',
      'bamboo': 'Bambusa vulgaris',
      'mushroom': 'Agaricus bisporus',
      'yeast': 'Saccharomyces cerevisiae',
      'e. coli': 'Escherichia coli',
      'ecoli': 'Escherichia coli'
    };

    const NON_BIO_BLOCKLIST = /\b(cobra\s+jet|mustang|fighter\s+jet|airplane|aircraft|helicopter|car|truck|bus|motorcycle|bicycle|iphone|laptop|computer|keyboard|phone|chair|table|sofa|couch|building|house|shoe|watch|bottle|cup|mug|tv|television|movie|film|video\s+game|human|person|selfie|man|woman|boy|girl|face)\b/i;

    const COCO_BLOCKED_CLASSES = new Set([
      'person','bicycle','car','motorcycle','airplane','bus','train','truck','boat','traffic light','fire hydrant',
      'stop sign','parking meter','bench','backpack','umbrella','handbag','tie','suitcase','frisbee','skis','snowboard',
      'sports ball','kite','baseball bat','baseball glove','skateboard','surfboard','tennis racket','bottle','wine glass',
      'cup','fork','knife','spoon','bowl','chair','couch','bed','dining table','toilet','tv','laptop','mouse','remote',
      'keyboard','cell phone','microwave','oven','toaster','sink','refrigerator','book','clock','vase','scissors',
      'teddy bear','hair drier','toothbrush'
    ]);

    const COCO_DIRECT_WILDLIFE = {
      'cow': { common: 'Domestic Cattle', sci: 'Bos taurus' },
      'horse': { common: 'Horse', sci: 'Equus caballus' },
      'sheep': { common: 'Domestic Sheep', sci: 'Ovis aries' },
      'dog': { common: 'Domestic Dog', sci: 'Canis lupus familiaris' },
      'cat': { common: 'Domestic Cat', sci: 'Felis catus' },
      'bird': { common: 'Bird (Aves)', sci: 'Aves' },
      'elephant': { common: 'Elephant', sci: 'Elephas maximus' },
      'bear': { common: 'Bear', sci: 'Ursus arctos' },
      'zebra': { common: 'Plains Zebra', sci: 'Equus quagga' },
      'giraffe': { common: 'Giraffe', sci: 'Giraffa camelopardalis' }
    };

    const CURATED_MICROBES = [
      { name: 'Escherichia coli', cat: 'Bacteria', taxId: '562', gram: 'Gram-negative rod', bio: 'Model enteric bacterium widely used in molecular biology and recombinant genetics.' },
      { name: 'Bacillus subtilis', cat: 'Bacteria', taxId: '1423', gram: 'Gram-positive rod', bio: 'Spore-forming soil bacterium studied for endospore formation and enzyme secretion.' },
      { name: 'Staphylococcus aureus', cat: 'Bacteria', taxId: '1280', gram: 'Gram-positive coccus', bio: 'Opportunistic pathogen studied extensively for antimicrobial resistance (MRSA).' },
      { name: 'Thermus aquaticus', cat: 'Bacteria', taxId: '271', gram: 'Thermophilic rod', bio: 'Hot-spring extremophile and source of heat-stable Taq DNA polymerase for PCR.' },
      { name: 'Halobacterium salinarum', cat: 'Archaea', taxId: '2242', gram: 'Halophilic archaeon', bio: 'Salt-loving archaeon harvesting light energy through bacteriorhodopsin.' },
      { name: 'Saccharomyces cerevisiae', cat: 'Fungi', taxId: '4932', gram: 'Budding yeast', bio: 'Eukaryotic model organism foundational to cell-cycle biology, baking, and brewing.' },
      { name: 'Aspergillus niger', cat: 'Fungi', taxId: '5061', gram: 'Filamentous fungus', bio: 'Industrial fungus producing citric acid and food-grade hydrolytic enzymes.' },
      { name: 'SARS-CoV-2', cat: 'Viruses', taxId: '2697049', gram: 'ssRNA(+) virus', bio: 'Betacoronavirus extensively sequenced globally for genomic epidemiology.' }
    ];

    const SEQ_SAMPLES = {
      HBB: { gene: 'HBB', ref: 'ATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAACGTG', seq: 'ATGGTGCATCTGACTCCTGTGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAACGTG' },
      TP53: { gene: 'TP53', ref: 'ATGGAGGAGCCGCAGTCAGATCCTAGCGTCGAGCCCCCTCTGAGTCAGGAAACATTTTCAGAC', seq: 'ATGGAGGAGCCGCAGTCAGATCCTAGCGTCGAGCCCCCTCTGAGTCAGGAAACATTTTCAGAC' },
      CFTR: { gene: 'CFTR', ref: 'ATGCAGAGGTCGCCTCTGGAAAAGGCCAGCGTTGTCTCCAAACTTTTTTTCAGCTGGACCAGA', seq: 'ATGCAGAGGTCGCCTCTGGAAAAGGCCAGCGTTGTCTCCAAACTTTTTTTCAGCTGGACCAGA' }
    };

    // =========================================================================
    // 2. UTILITIES & CREDITS LEDGER
    // =========================================================================
    function escHtml(s) {
      return String(s ?? '')
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/"/g, '"')
        .replace(/'/g, ''');
    }

    function escJsAttr(s) {
      return String(s ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '"')
        .replace(/\r?\n/g, ' ');
    }

    function stripHtml(h) {
      return String(h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function showToast(msg) {
      const t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.remove('hidden');
      clearTimeout(window._toastT);
      window._toastT = setTimeout(() => t.classList.add('hidden'), 2800);
    }

    function updateCreditsUI() {
      const b = document.getElementById('credits-badge');
      const m = document.getElementById('credits-modal-balance');
      if (b) b.textContent = credits;
      if (m) m.textContent = credits;
      safeStorageSet('tattva_credits', String(credits));
      const list = document.getElementById('credits-ledger-list');
      if (list) {
        list.innerHTML = creditLedger.length
          ? creditLedger.slice(0, 12).map(e => `<div class="flex justify-between px-3 py-1.5 rounded-lg well-slate"><span class="text-slate-300">${escHtml(e.action)}</span><span class="${e.delta < 0 ? 'text-amber-300' : 'text-emerald-300'} font-mono font-bold">${e.delta > 0 ? '+' + e.delta : e.delta}</span></div>`).join('')
          : `<p class="text-slate-500 text-center py-2">No credit deductions yet.</p>`;
      }
    }

    function chargeCredits(cost, action) {
      if (cost <= 0) return true;
      if (credits < cost) { showToast('Not enough credits remaining.'); return false; }
      credits -= cost;
      creditLedger.unshift({ action, delta: -cost, ts: Date.now() });
      safeStorageSet('tattva_ledger', JSON.stringify(creditLedger.slice(0, 30)));
      updateCreditsUI();
      return true;
    }

    function refundCredits(cost, action) {
      if (cost <= 0) return;
      credits += cost;
      creditLedger.unshift({ action: action + ' (refund)', delta: +cost, ts: Date.now() });
      safeStorageSet('tattva_ledger', JSON.stringify(creditLedger.slice(0, 30)));
      updateCreditsUI();
    }

    // =========================================================================
    // 3. DATABASE MATRIX MODAL & LIVE HEALTH PING
    // =========================================================================
    function renderDbMatrix() {
      const box = document.getElementById('db-matrix-list');
      if (!box) return;
      box.innerHTML = DEDICATED_DATABASES.map(d => `
        <div class="p-3 rounded-2xl well-slate flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold text-white">${escHtml(d.feature)}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-200 border border-cyan-400/25">${escHtml(d.db)}</span>
            </div>
            <div class="text-[11px] text-slate-400 mt-0.5">${escHtml(d.role)}</div>
          </div>
          <span id="db-status-${d.id}" class="px-2.5 py-1 rounded-full text-[10px] font-mono bg-slate-800 text-slate-300">Ready</span>
        </div>`).join('');
    }

    function openDbMatrixModal() {
      renderDbMatrix();
      document.getElementById('db-matrix-modal')?.classList.remove('hidden');
    }

    function closeDbMatrixModal() {
      document.getElementById('db-matrix-modal')?.classList.add('hidden');
    }

    async function pingAllDatabases() {
      showToast('Pinging all 10 dedicated scientific databases...');
      await Promise.all(DEDICATED_DATABASES.map(async d => {
        const el = document.getElementById(`db-status-${d.id}`); if (el) { el.textContent = 'Checking...'; el.className = 'px-2.5 py-1 rounded-full text-[10px] font-mono bg-cyan-500/15 text-cyan-200'; } const t0 = performance.now(); try { const res = await fetch(d.ping); const ms = Math.round(performance.now() - t0); if (res.ok && el) { el.textContent = `Online · ${ms}ms`;
            el.className = 'px-2.5 py-1 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-400/35';
          } else if (el) {
            el.textContent = `HTTP ${res.status}`; el.className = 'px-2.5 py-1 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300'; } } catch { if (el) { el.textContent = 'Blocked/Offline'; el.className = 'px-2.5 py-1 rounded-full text-[10px] font-mono bg-rose-500/20 text-rose-300'; } } })); }  // ========================================================================= // 4. AUTH GATE & CLOUD HEALTH (NO GEMINI PRO) // ========================================================================= function switchAuthTab(mode) { authMode = mode; const loginBtn = document.getElementById('auth-tab-login'); const regBtn = document.getElementById('auth-tab-register'); const subBtn = document.getElementById('auth-submit-btn'); if (mode === 'login') { if (loginBtn) loginBtn.className = 'py-2 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/35'; if (regBtn) regBtn.className = 'py-2 rounded-full text-xs font-semibold text-slate-400 hover:text-white'; if (subBtn) subBtn.textContent = 'Sign In'; } else { if (regBtn) regBtn.className = 'py-2 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/35'; if (loginBtn) loginBtn.className = 'py-2 rounded-full text-xs font-semibold text-slate-400 hover:text-white'; if (subBtn) subBtn.textContent = 'Create Account'; } }  function enterApp(email) { safeStorageSet('tattva_user_email', email \vert{}\vert{} 'demo@tattva.bio'); document.getElementById('auth-gate')?.classList.add('hidden'); document.getElementById('app-shell')?.classList.remove('hidden'); document.getElementById('chat-fab')?.classList.remove('hidden'); renderNotebook(); renderMicrobeCatalog('All'); updateCreditsUI(); detectBackendHealth(); }  function handleAuthSubmit(e) { if (e && typeof e.preventDefault === 'function') e.preventDefault(); const email = document.getElementById('auth-email')?.value.trim() \vert{}\vert{} ''; if (!email) return; enterApp(email); showToast(authMode === 'register' ? 'Account created — 25 credits ready.' : 'Signed in to Tattva.'); }  function demoSignIn() { enterApp('demo@tattva.bio'); showToast('Signed in as Demo User (25 free credits).'); }  function logoutUser() { stopCamera(); safeStorageRemove('tattva_user_email'); document.getElementById('app-shell')?.classList.add('hidden'); document.getElementById('chat-fab')?.classList.add('hidden'); document.getElementById('auth-gate')?.classList.remove('hidden'); toggleChatWidget(false); }  async function detectBackendHealth() { if (!BACKEND_BASE) return; try { const res = await fetch(`${BACKEND_BASE}/api/health`);
        if (!res.ok) return;
        const data = await res.json();
        const reported = String(data?.defaultModel || '');
        activeModel = /pro/i.test(reported) ? 'gemini-2.5-flash-lite' : (reported || 'gemini-2.5-flash-lite');
        serverAiReady = Boolean(data?.hasServerGeminiKey);
        const pill = document.getElementById('ai-engine-pill');
        const chatSub = document.getElementById('chat-sub-status');
        if (pill && serverAiReady) {
          pill.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-400"></span>10 Dedicated Databases + Cloud AI (${escHtml(activeModel)})`;
        }
        if (chatSub && serverAiReady) {
          chatSub.textContent = `Cloud AI (${activeModel}) · Thinking Enabled`;
        }
      } catch {
        serverAiReady = false;
      }
    }

    // =========================================================================
    // 5. NAVIGATION & SEARCH MODE
    // =========================================================================
    function switchView(view) {
      activeView = view;
      if (view !== 'photo') stopCamera();
      ['discover', 'photo', 'sequence', 'microbes', 'news', 'about'].forEach(v => {
        document.getElementById(`view-${v}`)?.classList.toggle('hidden', v !== view); const btn = document.getElementById(`nav-${v}`);
        if (btn) {
          btn.className = v === view
            ? 'px-3.5 py-1.5 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200'
            : 'px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-400 hover:text-white';
        }
      });
      if (view === 'news' && !newsLoaded) {
        newsLoaded = true;
        loadDailyNews();
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function toggleSearchMode() {
      searchMode = searchMode === 'direct' ? 'ai' : 'direct';
      const btn = document.getElementById('mode-toggle-btn');
      const sub = document.getElementById('search-submit-btn');
      const inp = document.getElementById('search-input');
      const hint = document.getElementById('search-mode-hint');
      if (searchMode === 'ai') {
        if (btn) {
          btn.textContent = 'AI Mode';
          btn.className = 'px-3.5 py-2 rounded-full text-xs font-bold bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 shrink-0 transition';
        }
        if (sub) sub.textContent = 'Ask AI';
        if (inp) inp.placeholder = 'Ask a biological question (e.g. Compare Tiger vs Cheetah, Why is King Cobra venomous?)...';
        if (hint) {
          hint.innerHTML = serverAiReady
            ? `AI Mode (${escHtml(activeModel)}): <strong>2 credits</strong> per new question · Grounded in dedicated scientific databases.`
            : `AI Mode (Multi-Database Synthesis): <strong>0 credits</strong> · Supports side-by-side <em>X vs Y</em> comparisons & literature citations.`;
        }
      } else {
        if (btn) {
          btn.textContent = 'Direct';
          btn.className = 'px-3.5 py-2 rounded-full text-xs font-bold well-slate text-cyan-200 hover:border-cyan-400/50 shrink-0 transition';
        }
        if (sub) sub.textContent = 'Search';
        if (inp) inp.placeholder = 'Search species (e.g. Cobra, Tiger, King Cobra, Ginkgo biloba, E. coli)...';
        if (hint) {
          hint.innerHTML = 'Direct Species Search: <strong>0 credits</strong> · Toggle <strong>Direct / AI Mode</strong> for natural-language comparisons.';
        }
      }
    }

    function handleMainSearch(e) {
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      const q = document.getElementById('search-input')?.value.trim() || '';
      if (!q) return;
      if (searchMode === 'ai') askAiMode(q);
      else runQuery(q);
    }

    // =========================================================================
    // 6. MULTI-DATABASE BIOLOGICAL RESOLVER
    //    GBIF Backbone + Catalogue of Life + iNaturalist/IUCN + NCBI + Europe PMC
    // =========================================================================
    function classifyKingdom(kingdomStr, iconicStr, sciName) {
      const k = (kingdomStr || iconicStr || '').toLowerCase();
      if (k.includes('bacteria') || k.includes('archaea') || k.includes('virus') || /\b(escherichia|bacillus|staphylococcus|thermus|halobacterium|mycobacterium|pseudomonas|sars-cov)\b/i.test(sciName)) {
        return { category: 'Microorganism', badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/35' };
      }
      if (k.includes('plant')) return { category: 'Plant', badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35' };
      if (k.includes('fung')) return { category: 'Fungus', badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/35' };
      return { category: 'Animal', badgeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35' };
    }

    function formatIucnBadge(cs) {
      if (!cs || !cs.status) return null;
      const code = String(cs.status).toUpperCase();
      const map = {
        LC: { label: 'IUCN: Least Concern (LC)', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35' },
        NT: { label: 'IUCN: Near Threatened (NT)', cls: 'bg-lime-500/20 text-lime-200 border-lime-400/35' },
        VU: { label: 'IUCN: Vulnerable (VU)', cls: 'bg-amber-500/20 text-amber-200 border-amber-400/35' },
        EN: { label: 'IUCN: Endangered (EN)', cls: 'bg-orange-500/20 text-orange-200 border-orange-400/35' },
        CR: { label: 'IUCN: Critically Endangered (CR)', cls: 'bg-rose-500/20 text-rose-200 border-rose-400/35' },
        EW: { label: 'IUCN: Extinct in Wild (EW)', cls: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/35' },
        EX: { label: 'IUCN: Extinct (EX)', cls: 'bg-slate-700 text-slate-200 border-slate-500' }
      };
      return map[code] || { label: `Conservation: ${cs.status_name || code}`, cls: 'bg-amber-500/15 text-amber-200 border-amber-400/30' };
    }

    function pickBestInatTaxon(results, targetSci, rawQuery) {
      if (!Array.isArray(results) || !results.length) return null;
      const tLow = targetSci.toLowerCase().trim();
      const qLow = rawQuery.toLowerCase().trim();
      const tWords = tLow.split(/\s+/).filter(Boolean);
      let best = null;
      let bestScore = -Infinity;

      for (const r of results) {
        const name = (r.name || '').toLowerCase().trim();
        const common = (r.preferred_common_name || '').toLowerCase().trim();
        let score = 0;

        if (name === tLow) {
          score += 3000;
        } else if (tWords.length >= 2) {
          const allMatch = tWords.every(w => name.split(/\s+/).includes(w));
          if (allMatch) score += 1400;
          else score -= 4000;
        } else {
          if (common === qLow) score += 1800;
          else if (name === qLow) score += 1700;
          else if (common.split(/\s+/).includes(qLow)) score += 600;
          else if (name.split(/\s+/).includes(qLow)) score += 500;
          else score -= 1200;
        }

        if (r.rank === 'species') score += 260;
        else if (r.rank === 'genus') score += 110;
        else if (r.rank === 'subspecies') score += 50;
        if (r.default_photo?.medium_url) score += 90;
        score += Math.min(70, Math.log10((r.observations_count || 0) + 1) * 12);

        if (score > bestScore) { bestScore = score; best = r; }
      }
      return bestScore >= 200 ? best : null;
    }

    function isBiologicalWikiSummary(wiki) {
      if (!wiki || !wiki.extract || wiki.type === 'disambiguation') return false;
      const text = `${wiki.description \vert{}\vert{} ''}${wiki.extract || ''}`.toLowerCase();
      if (/\b(aircraft|fighter|automobile|ford mustang|car|engine|film|movie|video game|band|album|song|character|comic|weapon|missile|rocket|corporation|company|roller coaster)\b/.test(text)) {
        return false;
      }
      return /\b(species|genus|family|order|phylum|kingdom|organism|animal|mammal|reptile|snake|bird|fish|insect|plant|tree|flower|flowering|shrub|fungus|bacterium|bacteria|archaeon|virus|microorganism|native to|habitat|venomous|carnivore|herbivore|flora|fauna)\b/.test(text);
    }

    function preferCommonName(rawQuery, inatCommon, wikiTitle, finalSci) {
      const qClean = String(rawQuery || '').trim();
      const qLow = qClean.toLowerCase();
      const titleCase = s => s.replace(/\b\w/g, c => c.toUpperCase());
      if (COMMON_ALIASES[qLow] && qClean.length >= 2) return titleCase(qClean);
      if (inatCommon && inatCommon.toLowerCase() !== finalSci.toLowerCase()) return titleCase(inatCommon);
      if (wikiTitle && wikiTitle.toLowerCase() !== finalSci.toLowerCase() && !/^[A-Z][a-z]+ [a-z]+$/.test(wikiTitle)) return wikiTitle;
      return inatCommon ? titleCase(inatCommon) : finalSci;
    }

    function isSimpleQuestion(q) {
      const s = String(q || '').trim().toLowerCase();
      return /^(is|are|can|do|does|did|what|why|how|where|when|which|who|tell me|explain)\b/.test(s) || s.includes('?');
    }

    function extractSubjectFromQuestion(q) {
      const s = String(q || '').toLowerCase().replace(/[?!.]+/g, ' ').trim();
      const keys = Object.keys(COMMON_ALIASES).sort((a, b) => b.length - a.length);
      for (const k of keys) {
        if (new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s)) return k;
      }
      return s
        .replace(/^(is|are|can|do|does|what is|what are|what does|why is|why do|how do|how does|where does|tell me about|explain)\s+(a|an|the)?\s*/i, '')
        .replace(/\s+(a fruit|a plant|a flower|an animal|a mammal|a reptile|poisonous|venomous|dangerous|edible|carnivore|herbivore|eat|live|grow|look like).*$/i, '')
        .trim();
    }

    function answerSimpleQuestionLocally(question, record) {
      const q = question.toLowerCase();
      const tax = record.taxonomy || {};
      const name = record.commonName;
      const sentences = String(record.description || '').split(/(?<=[.!?])\s+(?=[A-Z])/);
      const find = re => sentences.find(x => re.test(x));
      const say = (verdict, ...why) => `**${verdict}**\nWhy:\n${why.filter(Boolean).map(w => '• ' + w).join('\n')}`;
      const unknown = what => say("I can't tell from the data I have.", `The summary and taxonomy for ${name} don't state ${what}.`, 'Missing information is not a yes or a no.');  const groups = { mammal: ['class', /^mammalia$/i], bird: ['class', /^aves$/i], amphibian: ['class', /^amphibia$/i], reptile: ['class', /^(reptilia\vert{}squamata\vert{}testudines\vert{}crocodylia)$/i], insect: ['class', /^insecta$/i], fish: ['class', /^(actinopterygii\vert{}actinopteri\vert{}teleostei\vert{}elasmobranchii\vert{}chondrichthyes\vert{}holocephali)$/i], spider: ['order', /^araneae$/i], animal: ['kingdom', /^(animalia\vert{}metazoa)$/i], plant: ['kingdom', /^plantae$/i], fungus: ['kingdom', /^fungi$/i], bacterium: ['kingdom', /^bacteria$/i], bacteria: ['kingdom', /^bacteria$/i] }; const g = q.match(/^(?:is\vert{}are)\b.*\b(?:a\vert{}an)\s+(mammal\vert{}bird\vert{}amphibian\vert{}reptile\vert{}insect\vert{}fish\vert{}spider\vert{}animal\vert{}plant\vert{}fungus\vert{}bacterium\vert{}bacteria)\b/); if (g) { const [rank, pattern] = groups[g[1]]; const value = tax[rank]; if (!value) return unknown('its ' + rank); const yes = pattern.test(value); return say(`${yes ? 'Yes' : 'No'}, ${name} is${yes ? '' : 'not '}classed as: ${g[1]}.`, `Its ${rank} in the taxonomy is ${value}.`); }  if (/\bfruit\b/.test(q)) { const clue = find(/\b(fruits?\vert{}berry\vert{}berries\vert{}drupes?\vert{}pomes?\vert{}hips?)\b/i); return say(`${name} is an organism, not a fruit itself.`, `It belongs to kingdom ${tax.kingdom || record.logicalKingdom.category}.`,
          clue ? 'It is linked to a fruit: ' + clue : 'The summary does not say whether it produces one.');
      }

      if (/\b(venomous|poisonous|toxic|dangerous|edible)\b/.test(q)) {
        const word = q.match(/\b(venomous|poisonous|toxic|dangerous|edible)\b/)[1];
        const re = word === 'poisonous' || word === 'toxic' ? /\b(poisonous|toxic)\b/i : new RegExp('\\b' + word + '\\b', 'i');
        const clue = find(re);
        if (!clue) return unknown('whether it is ' + word);
        const denied = /\b(not|never|non)\b|\bnon-/i.test(clue);
        return say(denied ? 'The evidence includes a denial, so read it carefully.' : `The summary describes it as ${word}.`, clue, 'Check with an expert before handling or eating anything.');
      }

      if (/\b(endangered|extinct|threatened|conservation)\b/.test(q)) {
        return record.iucnBadge ? say('Status: ' + record.iucnBadge.label, 'Taken from the IUCN status on its record.') : unknown('its conservation status');
      }

      const topic = /\b(eat|eats|diet|food)\b/.test(q) ? /\b(carnivor\w*|herbivor\w*|omnivor\w*|prey\w*|feed\w*|eats?|diet\w*)\b/i
        : /\b(where|live|lives|habitat|native|found)\b/.test(q) ? /\b(native|found|habitat|lives?|distributed|occurs?|inhabits?)\b/i : null;
      if (topic) {
        const clue = find(topic);
        return clue ? say(clue, 'Quoted from the species summary.') : unknown('that');
      }
      const skip = new Set(['what', 'does', 'this', 'that', 'have', 'with', 'about', 'tell', 'explain', 'which', 'when', ...name.toLowerCase().split(' ')]);
      const words = (q.match(/[a-z]{4,}/g) || []).filter(w => !skip.has(w) && !skip.has(w.replace(/s$/, '')));
      if (/^(tell me|explain|what is|what are)\b/.test(q) && !words.length) return `**${name}**:${record.description}`;
      const clue = sentences.find(x => words.some(w => x.toLowerCase().includes(w)));
      return clue ? say('Closest evidence, which may not fully answer you:', clue) : unknown('an answer to that');
    }

    async function resolveSingleOrganism(rawQuery, strictSpecies = false) {
      const q = String(rawQuery || '').trim().replace(/\s+/g, ' ');
      if (!q || NON_BIO_BLOCKLIST.test(q)) return { found: false, reason: 'non-biological' };

      const qLower = q.toLowerCase();
      const mapped = COMMON_ALIASES[qLower] || q;

      try {
        const [gbifRes, inatRes] = await Promise.all([
          fetch(`https://api.gbif.org/v1/species/match?name=${encodeURIComponent(mapped)}`).then(r => r.ok ? r.json() : null).catch(() => null), fetch(`https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(mapped)}&per_page=15`).then(r => r.ok ? r.json() : null).catch(() => null)
        ]);

        const validGbif = gbifRes && (gbifRes.matchType === 'EXACT' || (gbifRes.matchType === 'FUZZY' && (gbifRes.confidence || 0) >= 90)) && gbifRes.kingdom;
        const gbifSci = validGbif ? (gbifRes.species || gbifRes.canonicalName || gbifRes.scientificName || mapped) : mapped;

        let taxon = pickBestInatTaxon(inatRes?.results, gbifSci, q);
        if (!taxon && validGbif && gbifSci.toLowerCase() !== mapped.toLowerCase()) {
          const inatExact = await fetch(`https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(gbifSci)}&per_page=10`).then(r => r.ok ? r.json() : null).catch(() => null); taxon = pickBestInatTaxon(inatExact?.results, gbifSci, q); }  const canonicalSci = taxon?.name \vert{}\vert{} (validGbif ? gbifSci : null);  const ncbiQuery = canonicalSci \vert{}\vert{} mapped; const ncbiRes = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=taxonomy&term=${encodeURIComponent(ncbiQuery + '[Scientific Name] OR ' + ncbiQuery)}&retmode=json`)
          .then(r => r.ok ? r.json() : null).catch(() => null);
        const ncbiTaxId = ncbiRes?.esearchresult?.idlist?.[0] || null;

        if (!canonicalSci && !ncbiTaxId) return { found: false, reason: 'not-found' };
        if (strictSpecies && !validGbif && !taxon) return { found: false, reason: 'unverified' };

        const finalSci = canonicalSci || mapped;

        const [colRes, inatDetailRes, wikiRes, papersRes] = await Promise.all([
          fetch(`https://api.checklistbank.org/dataset/3LR/nameusage/search?q=${encodeURIComponent(finalSci)}&limit=5`) .then(r => r.ok ? r.json() : null).catch(() => null), taxon?.id ? fetch(`https://api.inaturalist.org/v1/taxa/${taxon.id}`).then(r => r.ok ? r.json() : null).catch(() => null)
            : Promise.resolve(null),
          fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(finalSci.replace(/\s+/g, '_'))}`) .then(r => r.ok ? r.json() : null).catch(() => null), fetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent('TITLE:"' + finalSci + '"')}&format=json&pageSize=3`)
            .then(r => r.ok ? r.json() : null).catch(() => null)
        ]);

        const colMatch = (colRes?.result || []).find(r => (r.usage?.name?.scientificName || '').toLowerCase() === finalSci.toLowerCase()) || colRes?.result?.[0] || null;
        const fullInat = inatDetailRes?.results?.[0] || taxon;
        const bioWiki = isBiologicalWikiSummary(wikiRes) ? wikiRes : null;
        const iucnBadge = formatIucnBadge(fullInat?.conservation_status);

        const commonName = preferCommonName(q, fullInat?.preferred_common_name, bioWiki?.title, finalSci);

        const description = stripHtml(
          bioWiki?.extract
          || fullInat?.wikipedia_summary
          || `${commonName} (${finalSci}) is a verified biological taxon cross-referenced across Catalogue of Life, GBIF Backbone, iNaturalist, and NCBI Taxonomy.`
        );

        const photos = [];
        if (fullInat?.default_photo?.medium_url) photos.push(fullInat.default_photo.medium_url.replace('medium.', 'large.'));
        if (bioWiki?.thumbnail?.source && !photos.includes(bioWiki.thumbnail.source)) photos.push(bioWiki.thumbnail.source);

        const taxonomy = validGbif ? {
          kingdom: gbifRes.kingdom,
          phylum: gbifRes.phylum,
          class: gbifRes.class,
          order: gbifRes.order,
          family: gbifRes.family,
          genus: gbifRes.genus,
          species: gbifRes.species
        } : null;

        return {
          found: true,
          scientificName: finalSci,
          commonName,
          description,
          photos,
          observations: fullInat?.observations_count || 0,
          iucnBadge,
          ncbiTaxId,
          gbifKey: validGbif ? gbifRes.usageKey : null,
          colId: colMatch?.id || null,
          colStatus: colMatch?.usage?.status || null,
          inatId: fullInat?.id || null,
          wikiUrl: bioWiki?.content_urls?.desktop?.page || null,
          taxonomy,
          papers: papersRes?.resultList?.result || [],
          logicalKingdom: classifyKingdom(gbifRes?.kingdom, fullInat?.iconic_taxon_name, finalSci)
        };
      } catch {
        return { found: false, reason: 'network' };
      }
    }

    async function renderOccurrenceMap(gbifKey, scientificName) {
      const mapEl = document.getElementById('species-map');
      const statusEl = document.getElementById('map-status');
      if (!mapEl || typeof L === 'undefined') return;
      if (activeMap) { activeMap.remove(); activeMap = null; }

      activeMap = L.map(mapEl, { scrollWheelZoom: false }).setView([20, 15], 2);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors · GBIF',
        maxZoom: 18
      }).addTo(activeMap);

      if (!gbifKey) {
        if (statusEl) statusEl.textContent = 'No GBIF occurrence coordinates available for this taxon.';
        return;
      }

      try {
        const res = await fetch(`https://api.gbif.org/v1/occurrence/search?taxonKey=${encodeURIComponent(gbifKey)}&hasCoordinate=true&limit=80`); if (!res.ok) throw new Error(); const data = await res.json(); const pts = (data.results \vert{}\vert{} []).filter(p => typeof p.decimalLatitude === 'number' && typeof p.decimalLongitude === 'number'); if (!pts.length) { if (statusEl) statusEl.textContent = 'Global distribution indexed in GBIF (0 georeferenced points in recent sample).'; return; } const bounds = []; pts.forEach(p => { bounds.push([p.decimalLatitude, p.decimalLongitude]); L.circleMarker([p.decimalLatitude, p.decimalLongitude], { radius: 5, color: '#22d3ee', fillColor: '#10b981', fillOpacity: 0.78, weight: 1 }).bindPopup(`<strong>${escHtml(scientificName)}</strong><br/>${escHtml(p.country \vert{}\vert{} p.locality \vert{}\vert{} 'GBIF Occurrence')}${p.year ? ' (' + p.year + ')' : ''}`).addTo(activeMap);
        });
        if (bounds.length > 1) activeMap.fitBounds(bounds, { padding: [24, 24], maxZoom: 6 });
        if (statusEl) statusEl.textContent = `GBIF Occurrence DB: ${pts.length} verified georeferenced sightings.`;
      } catch {
        if (statusEl) statusEl.textContent = 'Could not load live GBIF coordinates.';
      }
    }

    async function runQuery(rawQuery) {
      const q = (rawQuery || '').trim();
      if (!q) return;
      if (activeView !== 'discover') switchView('discover');
      const searchInput = document.getElementById('search-input');
      if (searchInput) searchInput.value = q;
      if (isSimpleQuestion(q) && !COMMON_ALIASES[q.toLowerCase()]) {
        return askAiMode(q, true);
      }
      const aiContainer = document.getElementById('ai-answer-container');
      const loader = document.getElementById('search-loader');
      const box = document.getElementById('spotlight-container');
      if (aiContainer) aiContainer.innerHTML = '';
      if (box) box.innerHTML = '';
      loader?.classList.remove('hidden');

      const seq = ++querySeq;
      const d = await resolveSingleOrganism(q);
      if (seq !== querySeq) return;
      loader?.classList.add('hidden');
      if (!box) return;

      if (!d.found) {
        box.innerHTML = `
          <div class="card-slate rounded-3xl p-8 text-center">
            <div class="font-display text-xl font-bold text-amber-300 mb-2">Organism Not Found</div>
            <p class="text-sm text-slate-300 max-w-lg mx-auto">
              No verified living organism matched "<strong>${escHtml(q)}</strong>". Non-biological topics (vehicles, aircraft like <em>Cobra Jet</em>, movies, everyday objects) are strictly filtered out.
            </p>
          </div>`;
        return;
      }

      window.currentSpeciesContext = `Species: ${d.commonName} (${d.scientificName}). Kingdom: ${d.logicalKingdom.category}. Summary: ${d.description.slice(0, 300)}`;

      const taxChain = d.taxonomy
        ? ['kingdom', 'phylum', 'class', 'order', 'family', 'genus', 'species']
            .filter(k => d.taxonomy[k])
            .map(k => `<span class="px-2.5 py-1 rounded-full well-slate text-[11px]"><span class="text-slate-400 uppercase text-[9px] mr-1">${k}</span><strong class="text-cyan-100">${escHtml(d.taxonomy[k])}</strong></span>`)
            .join('')
        : '';

      box.innerHTML = `
        <article class="card-slate rounded-3xl p-6 sm:p-8 space-y-6">
          <div class="grid md:grid-cols-12 gap-6 items-start">
            <div class="md:col-span-5 space-y-3">
              ${d.photos[0]
                ? `<div class="relative">
                    <img src="${escHtml(d.photos[0])}" alt="${escHtml(d.commonName)}" onerror="this.src='https://placehold.co/600x420/081220/22d3ee?text=${encodeURIComponent(d.scientificName)}'" class="w-full h-72 object-cover rounded-2xl border border-slate-700/80 shadow-xl" />
                    <span class="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-cyan-400/30 text-[10px] font-bold text-cyan-200">Photo DB: iNaturalist</span>
                  </div>`
                : `<div class="w-full h-72 rounded-2xl well-slate flex flex-col items-center justify-center text-center p-6"><div class="text-cyan-300 font-display font-bold text-lg italic mb-1">${escHtml(d.scientificName)}</div><div class="text-xs text-slate-400">Microbial / Genomics Specimen</div></div>`}
              <div class="flex flex-wrap gap-2">
                <button type="button" onclick="saveToNotebook('${escJsAttr(d.commonName)}','${escJsAttr(d.scientificName)}','${escJsAttr(d.ncbiTaxId || '')}')" class="btn-primary flex-1 py-2.5 rounded-full text-xs">Save to Notebook</button>
                <button type="button" onclick="sendToCompare('${escJsAttr(d.scientificName)}')" class="px-4 py-2.5 rounded-full text-xs font-bold well-slate text-cyan-200 hover:border-cyan-400/45 transition">Compare</button>
              </div>
            </div>

            <div class="md:col-span-7">
              <div class="flex flex-wrap gap-2 mb-2.5">
                <span class="px-3 py-1 rounded-full text-xs font-bold border ${d.logicalKingdom.badgeClass}">${escHtml(d.logicalKingdom.category)}</span>${d.iucnBadge ? `<span class="px-3 py-1 rounded-full text-xs font-bold border ${d.iucnBadge.cls}">${escHtml(d.iucnBadge.label)}</span>` : ''}
                ${d.colId ? `<span class="px-3 py-1 rounded-full text-xs font-mono bg-teal-500/15 text-teal-200 border border-teal-400/30">COL: ${escHtml(d.colStatus || 'Verified')}</span>` : ''}
                ${d.ncbiTaxId ? `<span class="px-3 py-1 rounded-full text-xs font-mono bg-sky-500/15 text-sky-300 border border-sky-400/25">NCBI TaxID: ${escHtml(d.ncbiTaxId)}</span>` : ''}
                ${d.observations ? `<span class="px-3 py-1 rounded-full text-xs bg-slate-800/90 text-slate-200">${d.observations.toLocaleString()} field sightings</span>` : ''}
              </div>

              <h3 class="font-display text-3xl sm:text-4xl font-black text-white leading-tight">${escHtml(d.commonName)}</h3>
              <p class="text-base italic text-cyan-300 font-medium mb-4">${escHtml(d.scientificName)}</p>
              <p class="text-sm text-slate-200 leading-relaxed mb-5">${escHtml(
