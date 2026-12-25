// =========================================================================
    // 1. STATE, DEDICATED DATABASE REGISTRY & STRICT BIOLOGICAL ALIASES
    // =========================================================================
    const BACKEND_BASE = ''; // Empty when served from same Vercel/Express domain
    let activeView = 'discover';
    let authMode = 'login';
    let searchMode = 'direct';
    let newsSource = 'epmc'; // 'epmc' | 'crossref'
    let lastNewsTopic = 'biodiversity genomics microbiology';
    function readList(key) {
      try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; }
      catch { return []; }
    }
    let querySeq = 0;
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (url, opts = {}) => (!opts.signal && /^https?:/.test(String(url)) && AbortSignal.timeout)
      ? nativeFetch(url, { ...opts, signal: AbortSignal.timeout(12000) }) : nativeFetch(url, opts);
    let credits = Number(localStorage.getItem('tattva_credits') || '25') || 0;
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
      return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    }
    function escJsAttr(s) {
      return String(s ?? '').replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\r?\n/g,' ');
    }
    function stripHtml(h) {
      return String(h || '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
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
      localStorage.setItem('tattva_credits', String(credits));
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
      localStorage.setItem('tattva_ledger', JSON.stringify(creditLedger.slice(0, 30)));
      updateCreditsUI();
      return true;
    }
    function refundCredits(cost, action) {
      if (cost <= 0) return;
      credits += cost;
      creditLedger.unshift({ action: action + ' (refund)', delta: +cost, ts: Date.now() });
      localStorage.setItem('tattva_ledger', JSON.stringify(creditLedger.slice(0, 30)));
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
        const el = document.getElementById(`db-status-${d.id}`);
        if (el) { el.textContent = 'Checking...'; el.className = 'px-2.5 py-1 rounded-full text-[10px] font-mono bg-cyan-500/15 text-cyan-200'; }
        const t0 = performance.now();
        try {
          const res = await fetch(d.ping);
          const ms = Math.round(performance.now() - t0);
          if (res.ok && el) {
            el.textContent = `Online · ${ms}ms`;
            el.className = 'px-2.5 py-1 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-400/35';
          } else if (el) {
            el.textContent = `HTTP ${res.status}`;
            el.className = 'px-2.5 py-1 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300';
          }
        } catch {
          if (el) {
            el.textContent = 'Blocked/Offline';
            el.className = 'px-2.5 py-1 rounded-full text-[10px] font-mono bg-rose-500/20 text-rose-300';
          }
        }
      }));
    }

    // =========================================================================
    // 4. AUTH GATE & CLOUD HEALTH (NO GEMINI PRO)
    // =========================================================================
    function switchAuthTab(mode) {
      authMode = mode;
      const loginBtn = document.getElementById('auth-tab-login');
      const regBtn = document.getElementById('auth-tab-register');
      const subBtn = document.getElementById('auth-submit-btn');
      if (mode === 'login') {
        loginBtn.className = 'py-2 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/35';
        regBtn.className = 'py-2 rounded-full text-xs font-semibold text-slate-400 hover:text-white';
        subBtn.textContent = 'Sign In';
      } else {
        regBtn.className = 'py-2 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/35';
        loginBtn.className = 'py-2 rounded-full text-xs font-semibold text-slate-400 hover:text-white';
        subBtn.textContent = 'Create Account';
      }
    }
    function enterApp(email) {
      localStorage.setItem('tattva_user_email', email || 'demo@tattva.bio');
      document.getElementById('auth-gate').classList.add('hidden');
      document.getElementById('app-shell').classList.remove('hidden');
      document.getElementById('chat-fab').classList.remove('hidden');
      renderNotebook();
      renderMicrobeCatalog('All');
      updateCreditsUI();
      detectBackendHealth();
    }
    function handleAuthSubmit(e) {
      e.preventDefault();
      const email = document.getElementById('auth-email').value.trim();
      if (!email) return;
      enterApp(email);
      showToast(authMode === 'register' ? 'Account created — 25 credits ready.' : 'Signed in to Tattva.');
    }
    function demoSignIn() {
      enterApp('demo@tattva.bio');
      showToast('Signed in as Demo User (25 free credits).');
    }
    function logoutUser() {
      stopCamera();
      localStorage.removeItem('tattva_user_email');
      document.getElementById('app-shell').classList.add('hidden');
      document.getElementById('chat-fab').classList.add('hidden');
      document.getElementById('auth-gate').classList.remove('hidden');
      toggleChatWidget(false);
    }
    async function detectBackendHealth() {
      if (!BACKEND_BASE) return;
      try {
        const res = await fetch(`${BACKEND_BASE}/api/health`);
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
          chatSub.textContent = `Cloud AI (${activeModel}) · 2 credits/query`;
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
      ['discover','photo','sequence','microbes','news'].forEach(v => {
        document.getElementById(`view-${v}`)?.classList.toggle('hidden', v !== view);
        const btn = document.getElementById(`nav-${v}`);
        if (btn) btn.className = v === view
          ? 'px-3.5 py-1.5 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200'
          : 'px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-400 hover:text-white';
      });
      if (view === 'news' && !newsLoaded) { newsLoaded = true; loadDailyNews(); }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function toggleSearchMode() {
      searchMode = searchMode === 'direct' ? 'ai' : 'direct';
      const btn = document.getElementById('mode-toggle-btn');
      const sub = document.getElementById('search-submit-btn');
      const inp = document.getElementById('search-input');
      const hint = document.getElementById('search-mode-hint');
      if (searchMode === 'ai') {
        btn.textContent = 'AI Mode';
        btn.className = 'px-3.5 py-2 rounded-full text-xs font-bold bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 shrink-0 transition';
        sub.textContent = 'Ask AI';
        inp.placeholder = 'Ask a biological question (e.g. Compare Tiger vs Cheetah, Why is King Cobra venomous?)...';
        hint.innerHTML = serverAiReady
          ? `AI Mode (${escHtml(activeModel)}): <strong>2 credits</strong> per new question &middot; Grounded in dedicated scientific databases.`
          : `AI Mode (Multi-Database Synthesis): <strong>0 credits</strong> &middot; Supports side-by-side <em>X vs Y</em> comparisons &amp; literature citations.`;
      } else {
        btn.textContent = 'Direct';
        btn.className = 'px-3.5 py-2 rounded-full text-xs font-bold well-slate text-cyan-200 hover:border-cyan-400/50 shrink-0 transition';
        sub.textContent = 'Search';
        inp.placeholder = 'Search species (e.g. Cobra, Tiger, King Cobra, Ginkgo biloba, E. coli)...';
        hint.innerHTML = 'Direct Species Search: <strong>0 credits</strong> &middot; Toggle <strong>Direct / AI Mode</strong> for natural-language comparisons.';
      }
    }

    function handleMainSearch(e) {
      e.preventDefault();
      const q = document.getElementById('search-input').value.trim();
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
          else score -= 4000; // Disqualifies Cheetah when searching Panthera tigris!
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
      const text = `${wiki.description || ''} ${wiki.extract || ''}`.toLowerCase();
      if (/\b(aircraft|fighter|automobile|ford mustang|car|engine|film|movie|video game|band|album|song|character|comic|weapon|missile|rocket|corporation|company|roller coaster)\b/.test(text)) {
        return false;
      }
      return /\b(species|genus|family|order|phylum|kingdom|organism|animal|mammal|reptile|snake|bird|fish|insect|plant|tree|flower|flowering|shrub|fungus|bacterium|bacteria|archaeon|virus|microorganism|native to|habitat|venomous|carnivore|herbivore|flora|fauna)\b/.test(text);
    }

    // Always prefer a clean, human-readable common name first over a raw Latin binomial
    function preferCommonName(rawQuery, inatCommon, wikiTitle, finalSci) {
      const qClean = String(rawQuery || '').trim();
      const qLow = qClean.toLowerCase();
      const titleCase = s => s.replace(/\b\w/g, c => c.toUpperCase());
      if (COMMON_ALIASES[qLow] && qClean.length >= 2) return titleCase(qClean);
      if (inatCommon && inatCommon.toLowerCase() !== finalSci.toLowerCase()) return titleCase(inatCommon);
      if (wikiTitle && wikiTitle.toLowerCase() !== finalSci.toLowerCase() && !/^[A-Z][a-z]+ [a-z]+$/.test(wikiTitle)) return wikiTitle;
      return inatCommon ? titleCase(inatCommon) : finalSci;
    }

    // Detect simple natural-language questions (e.g. "is rose a fruit?", "what does a tiger eat?")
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
      const unknown = what => say('I can\'t tell from the data I have.', `The summary and taxonomy for ${name} don't state ${what}.`, 'Missing information is not a yes or a no.');

      // 1. Group membership: decided by taxonomy, not by words in the description
      const groups = {
        mammal: ['class', /^mammalia$/i], bird: ['class', /^aves$/i], amphibian: ['class', /^amphibia$/i],
        reptile: ['class', /^(reptilia|squamata|testudines|crocodylia)$/i], insect: ['class', /^insecta$/i],
        fish: ['class', /^(actinopterygii|actinopteri|teleostei|elasmobranchii|chondrichthyes|holocephali)$/i],
        spider: ['order', /^araneae$/i], animal: ['kingdom', /^(animalia|metazoa)$/i], plant: ['kingdom', /^plantae$/i],
        fungus: ['kingdom', /^fungi$/i], bacterium: ['kingdom', /^bacteria$/i], bacteria: ['kingdom', /^bacteria$/i]
      };
      const g = q.match(/^(?:is|are)\b.*\b(?:a|an)\s+(mammal|bird|amphibian|reptile|insect|fish|spider|animal|plant|fungus|bacterium|bacteria)\b/);
      if (g) {
        const [rank, pattern] = groups[g[1]];
        const value = tax[rank];
        if (!value) return unknown('its ' + rank);
        const yes = pattern.test(value);
        return say(`${yes ? 'Yes' : 'No'}, ${name} is ${yes ? '' : 'not '}classed as: ${g[1]}.`, `Its ${rank} in the taxonomy is ${value}.`);
      }

      // 2. Organism versus the part it produces
      if (/\bfruit\b/.test(q)) {
        const clue = find(/\b(fruits?|berry|berries|drupes?|pomes?|hips?)\b/i);
        return say(`${name} is an organism, not a fruit itself.`, `It belongs to kingdom ${tax.kingdom || record.logicalKingdom.category}.`,
          clue ? 'It is linked to a fruit: ' + clue : 'The summary does not say whether it produces one.');
      }

      // 3. Safety: check denials first, never assume "safe"
      if (/\b(venomous|poisonous|toxic|dangerous|edible)\b/.test(q)) {
        const word = q.match(/\b(venomous|poisonous|toxic|dangerous|edible)\b/)[1];
        const re = word === 'poisonous' || word === 'toxic' ? /\b(poisonous|toxic)\b/i : new RegExp('\\b' + word + '\\b', 'i');
        const clue = find(re);
        if (!clue) return unknown('whether it is ' + word);
        const denied = /\b(not|never|non)\b|\bnon-/i.test(clue);
        return say(denied ? 'The evidence includes a denial, so read it carefully.' : `The summary describes it as ${word}.`, clue, 'Check with an expert before handling or eating anything.');
      }

      // 4. Conservation status comes from the IUCN record
      if (/\b(endangered|extinct|threatened|conservation)\b/.test(q)) {
        return record.iucnBadge ? say('Status: ' + record.iucnBadge.label, 'Taken from the IUCN status on its record.') : unknown('its conservation status');
      }

      // 5. Other questions: answer only with a sentence that addresses them
      const topic = /\b(eat|eats|diet|food)\b/.test(q) ? /\b(carnivor\w*|herbivor\w*|omnivor\w*|prey\w*|feed\w*|eats?|diet\w*)\b/i
        : /\b(where|live|lives|habitat|native|found)\b/.test(q) ? /\b(native|found|habitat|lives?|distributed|occurs?|inhabits?)\b/i : null;
      if (topic) {
        const clue = find(topic);
        return clue ? say(clue, 'Quoted from the species summary.') : unknown('that');
      }
      const skip = new Set(['what','does','this','that','have','with','about','tell','explain','which','when', ...name.toLowerCase().split(' ')]);
      const words = (q.match(/[a-z]{4,}/g) || []).filter(w => !skip.has(w) && !skip.has(w.replace(/s$/, '')));
      if (/^(tell me|explain|what is|what are)\b/.test(q) && !words.length) return `**${name}**: ${record.description}`;
      const clue = sentences.find(x => words.some(w => x.toLowerCase().includes(w)));
      return clue ? say('Closest evidence, which may not fully answer you:', clue) : unknown('an answer to that');
    }

    async function resolveSingleOrganism(rawQuery, strictSpecies = false) {
      const q = String(rawQuery || '').trim().replace(/\s+/g, ' ');
      if (!q || NON_BIO_BLOCKLIST.test(q)) return { found: false, reason: 'non-biological' };

      const qLower = q.toLowerCase();
      const mapped = COMMON_ALIASES[qLower] || q;

      try {
        // Dedicated Database 1 (GBIF Backbone) + Dedicated Database 2 (iNaturalist Taxa)
        const [gbifRes, inatRes] = await Promise.all([
          fetch(`https://api.gbif.org/v1/species/match?name=${encodeURIComponent(mapped)}`).then(r => r.ok ? r.json() : null).catch(() => null),
          fetch(`https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(mapped)}&per_page=15`).then(r => r.ok ? r.json() : null).catch(() => null)
        ]);

        const validGbif = gbifRes && (gbifRes.matchType === 'EXACT' || (gbifRes.matchType === 'FUZZY' && (gbifRes.confidence || 0) >= 90)) && gbifRes.kingdom;
        const gbifSci = validGbif ? (gbifRes.species || gbifRes.canonicalName || gbifRes.scientificName || mapped) : mapped;

        let taxon = pickBestInatTaxon(inatRes?.results, gbifSci, q);
        if (!taxon && validGbif && gbifSci.toLowerCase() !== mapped.toLowerCase()) {
          const inatExact = await fetch(`https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(gbifSci)}&per_page=10`).then(r => r.ok ? r.json() : null).catch(() => null);
          taxon = pickBestInatTaxon(inatExact?.results, gbifSci, q);
        }

        const canonicalSci = taxon?.name || (validGbif ? gbifSci : null);

        // Dedicated Database 3 (NCBI Taxonomy)
        const ncbiQuery = canonicalSci || mapped;
        const ncbiRes = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=taxonomy&term=${encodeURIComponent(ncbiQuery + '[Scientific Name] OR ' + ncbiQuery)}&retmode=json`)
          .then(r => r.ok ? r.json() : null).catch(() => null);
        const ncbiTaxId = ncbiRes?.esearchresult?.idlist?.[0] || null;

        if (!canonicalSci && !ncbiTaxId) return { found: false, reason: 'not-found' };
        if (strictSpecies && !validGbif && !taxon) return { found: false, reason: 'unverified' };

        const finalSci = canonicalSci || mapped;

        // Parallel enrichment from separate specialized databases:
        // Dedicated Database 4 (Catalogue of Life ChecklistBank), Dedicated Database 5 (iNaturalist Full IUCN),
        // Dedicated Database 6 (Wikipedia Bio-Filtered Summary), Dedicated Database 7 (Europe PMC Literature)
        const [colRes, inatDetailRes, wikiRes, papersRes] = await Promise.all([
          fetch(`https://api.checklistbank.org/dataset/3LR/nameusage/search?q=${encodeURIComponent(finalSci)}&limit=5`)
            .then(r => r.ok ? r.json() : null).catch(() => null),
          taxon?.id
            ? fetch(`https://api.inaturalist.org/v1/taxa/${taxon.id}`).then(r => r.ok ? r.json() : null).catch(() => null)
            : Promise.resolve(null),
          fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(finalSci.replace(/\s+/g, '_'))}`)
            .then(r => r.ok ? r.json() : null).catch(() => null),
          fetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent('TITLE:"' + finalSci + '"')}&format=json&pageSize=3`)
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
        attribution: '&copy; OpenStreetMap contributors &middot; GBIF',
        maxZoom: 18
      }).addTo(activeMap);

      if (!gbifKey) {
        if (statusEl) statusEl.textContent = 'No GBIF occurrence coordinates available for this taxon.';
        return;
      }

      try {
        const res = await fetch(`https://api.gbif.org/v1/occurrence/search?taxonKey=${encodeURIComponent(gbifKey)}&hasCoordinate=true&limit=80`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        const pts = (data.results || []).filter(p => typeof p.decimalLatitude === 'number' && typeof p.decimalLongitude === 'number');
        if (!pts.length) {
          if (statusEl) statusEl.textContent = 'Global distribution indexed in GBIF (0 georeferenced points in recent sample).';
          return;
        }
        const bounds = [];
        pts.forEach(p => {
          bounds.push([p.decimalLatitude, p.decimalLongitude]);
          L.circleMarker([p.decimalLatitude, p.decimalLongitude], {
            radius: 5, color: '#22d3ee', fillColor: '#10b981', fillOpacity: 0.78, weight: 1
          }).bindPopup(`<strong>${escHtml(scientificName)}</strong><br/>${escHtml(p.country || p.locality || 'GBIF Occurrence')}${p.year ? ' (' + p.year + ')' : ''}`).addTo(activeMap);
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
      document.getElementById('search-input').value = q;
      // Automatically route natural-language questions (e.g. "Is rose a fruit?") to AI/Reasoning Mode
      if (isSimpleQuestion(q) && !COMMON_ALIASES[q.toLowerCase()]) {
        return askAiMode(q, true); // typed in Direct search: free local answer
      }
      document.getElementById('ai-answer-container').innerHTML = '';
      const loader = document.getElementById('search-loader');
      const box = document.getElementById('spotlight-container');
      box.innerHTML = '';
      loader.classList.remove('hidden');

      const seq = ++querySeq;
      const d = await resolveSingleOrganism(q);
      if (seq !== querySeq) return;
      loader.classList.add('hidden');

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

      const taxChain = d.taxonomy
        ? ['kingdom','phylum','class','order','family','genus','species']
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
                <span class="px-3 py-1 rounded-full text-xs font-bold border ${d.logicalKingdom.badgeClass}">${escHtml(d.logicalKingdom.category)}</span>
                ${d.iucnBadge ? `<span class="px-3 py-1 rounded-full text-xs font-bold border ${d.iucnBadge.cls}">${escHtml(d.iucnBadge.label)}</span>` : ''}
                ${d.colId ? `<span class="px-3 py-1 rounded-full text-xs font-mono bg-teal-500/15 text-teal-200 border border-teal-400/30">COL: ${escHtml(d.colStatus || 'Verified')}</span>` : ''}
                ${d.ncbiTaxId ? `<span class="px-3 py-1 rounded-full text-xs font-mono bg-sky-500/15 text-sky-300 border border-sky-400/25">NCBI TaxID: ${escHtml(d.ncbiTaxId)}</span>` : ''}
                ${d.observations ? `<span class="px-3 py-1 rounded-full text-xs bg-slate-800/90 text-slate-200">${d.observations.toLocaleString()} field sightings</span>` : ''}
              </div>

              <h3 class="font-display text-3xl sm:text-4xl font-black text-white leading-tight">${escHtml(d.commonName)}</h3>
              <p class="text-base italic text-cyan-300 font-medium mb-4">${escHtml(d.scientificName)}</p>
              <p class="text-sm text-slate-200 leading-relaxed mb-5">${escHtml(d.description)}</p>

              ${taxChain ? `<div class="mb-5"><div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Verified Taxonomic Lineage (GBIF Backbone DB)</div><div class="flex flex-wrap gap-1.5">${taxChain}</div></div>` : ''}

              <div class="flex flex-wrap gap-2">
                ${d.colId ? `<a href="https://www.catalogueoflife.org/data/taxon/${encodeURIComponent(d.colId)}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-full text-xs font-bold well-slate text-teal-200 hover:border-teal-400/45">Catalogue of Life &nearr;</a>` : ''}
                <a href="${d.gbifKey ? 'https://www.gbif.org/species/' + d.gbifKey : 'https://www.gbif.org/species/search?q=' + encodeURIComponent(d.scientificName)}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-full text-xs font-bold well-slate text-emerald-200 hover:border-emerald-400/45">GBIF Backbone &nearr;</a>
                <a href="https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?name=${encodeURIComponent(d.scientificName)}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-full text-xs font-bold well-slate text-sky-200 hover:border-sky-400/45">NCBI Taxonomy &nearr;</a>
                ${d.inatId ? `<a href="https://www.inaturalist.org/taxa/${d.inatId}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-full text-xs font-bold well-slate text-cyan-200 hover:border-cyan-400/45">iNaturalist &nearr;</a>` : ''}
                ${d.wikiUrl ? `<a href="${escHtml(d.wikiUrl)}" target="_blank" rel="noopener" class="px-3.5 py-2 rounded-full text-xs font-bold well-slate text-slate-200 hover:border-slate-400/45">Wikipedia &nearr;</a>` : ''}
              </div>
            </div>
          </div>

          <!-- GLOBAL DISTRIBUTION MAP (DEDICATED GBIF OCCURRENCE DB) -->
          <div class="pt-5 border-t border-slate-700/60">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div class="text-xs font-bold uppercase tracking-wider text-cyan-300">Global Distribution Map &middot; Dedicated GBIF Occurrence Database</div>
              <div id="map-status" class="text-[11px] text-slate-400">Loading georeferenced occurrences...</div>
            </div>
            <div id="species-map" class="w-full h-64 rounded-2xl border border-slate-700/70"></div>
          </div>

          <!-- RECENT LITERATURE (DEDICATED EUROPE PMC DB) -->
          ${d.papers.length ? `
          <div class="pt-5 border-t border-slate-700/60">
            <div class="text-xs font-bold uppercase tracking-wider text-amber-300 mb-3">Peer-Reviewed Literature &middot; Dedicated Europe PMC Database</div>
            <div class="grid sm:grid-cols-3 gap-3">
              ${d.papers.map(p => `
                <a href="${p.pmid ? 'https://pubmed.ncbi.nlm.nih.gov/' + p.pmid + '/' : 'https://europepmc.org/search?query=' + encodeURIComponent(p.title || d.scientificName)}" target="_blank" rel="noopener" class="p-3.5 rounded-2xl well-slate hover:border-cyan-400/40 block transition">
                  <div class="text-[10px] font-bold text-amber-300 mb-1">${escHtml(p.pubYear || 'Recent')} &middot; ${escHtml(p.journalTitle || 'Journal')}</div>
                  <div class="text-xs text-slate-200 font-semibold leading-snug">${escHtml(stripHtml(p.title || '').slice(0, 100))}</div>
                </a>`).join('')}
            </div>
          </div>` : ''}
        </article>`;

      renderOccurrenceMap(d.gbifKey, d.scientificName);
    }

    // =========================================================================
    // 7. AI MODE (MULTI-DB GROUNDED + FLASH-LITE BACKEND WHEN LIVE)
    // =========================================================================
    async function askAiMode(question, free = false) {
      const q = question.trim();
      if (!q) return;
      const aiBox = document.getElementById('ai-answer-container');
      const spotBox = document.getElementById('spotlight-container');
      const loader = document.getElementById('search-loader');
      spotBox.innerHTML = '';
      aiBox.innerHTML = '';

      const seq = ++querySeq;
      const cacheKey = (free ? 'local:' : '') + q.toLowerCase();
      if (aiCache.has(cacheKey)) {
        loader.classList.add('hidden');
        aiBox.innerHTML = aiCache.get(cacheKey);
        showToast('Loaded from cache (0 credits).');
        return;
      }

      loader.classList.remove('hidden');

      const vsMatch = q.match(/(?:compare\s+)?([a-zA-Z.\s]+?)\s+(?:vs\.?|versus|and)\s+([a-zA-Z.\s]+)/i);
      let contextRecords = [];
      if (vsMatch) {
        const [r1, r2] = await Promise.all([resolveSingleOrganism(vsMatch[1]), resolveSingleOrganism(vsMatch[2])]);
        if (r1.found) contextRecords.push(r1);
        if (r2.found) contextRecords.push(r2);
      } else {
        const subject = extractSubjectFromQuestion(q);
        const r = await resolveSingleOrganism(subject || q.replace(/\?+$/, ''));
        if (r.found) contextRecords.push(r);
      }

      if (seq !== querySeq) return;

      if (serverAiReady && !free) {
        if (!chargeCredits(2, 'AI Mode Synthesis')) { loader.classList.add('hidden'); return; }
        try {
          const res = await fetch(`${BACKEND_BASE}/api/ai/ask`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: q, model: activeModel, context: contextRecords.map(r => ({ name: r.commonName, sci: r.scientificName, summary: r.description })) })
          });
          if (!res.ok) throw new Error();
          const data = await res.json();
          const html = renderAiCard(q, data.text || 'Synthesis complete.', contextRecords, `Tattva Cloud AI (${activeModel})`);
          aiCache.set(cacheKey, html);
          aiBox.innerHTML = html;
          loader.classList.add('hidden');
          return;
        } catch {
          refundCredits(2, 'AI Mode Synthesis');
        }
      }

      loader.classList.add('hidden');
      let bodyText = '';
      if (contextRecords.length === 2) {
        const [a, b] = contextRecords;
        bodyText = `**${a.commonName}** (*${a.scientificName}*, ${a.taxonomy?.family || a.logicalKingdom.category}${a.iucnBadge ? ', ' + a.iucnBadge.label : ''}) vs. **${b.commonName}** (*${b.scientificName}*, ${b.taxonomy?.family || b.logicalKingdom.category}${b.iucnBadge ? ', ' + b.iucnBadge.label : ''}).\n\n• **${a.commonName}:** ${a.description}\n\n• **${b.commonName}:** ${b.description}`;
      } else if (contextRecords.length === 1) {
        const a = contextRecords[0];
        bodyText = isSimpleQuestion(q)
          ? answerSimpleQuestionLocally(q, a)
          : `**${a.commonName}** (*${a.scientificName}*) is verified in GBIF Backbone & Catalogue of Life under **${a.logicalKingdom.category}**${a.taxonomy?.family ? ` (Family: ${a.taxonomy.family})` : ''}${a.iucnBadge ? ` — ${a.iucnBadge.label}` : ''}.\n\n${a.description}`;
      } else {
        bodyText = `No exact living organism was parsed from "${q}". Try asking about a species (e.g., *King Cobra*), comparing two organisms (*Tiger vs Cheetah*), or open **Sequence Lab** for DNA GC%, UniProtKB & ClinVar checks.`;
      }

      const html = renderAiCard(q, bodyText, contextRecords, 'Multi-Database Synthesis (0 credits)');
      aiCache.set(cacheKey, html);
      aiBox.innerHTML = html;
    }

    function renderAiCard(q, text, records, engineLabel) {
      const formatted = escHtml(text)
        .replace(/\*\*(.+?)\*\*/g, '<strong class="text-white">$1</strong>')
        .replace(/\*(.+?)\*/g, '<em class="text-cyan-200">$1</em>')
        .replace(/\n/g, '<br/>');
      const chips = records.map(r => `
        <button type="button" onclick="runQuery('${escJsAttr(r.scientificName)}')" class="px-3 py-1 rounded-full text-xs font-bold well-slate text-cyan-200 hover:border-cyan-400/50">
          Open ${escHtml(r.commonName)} (${escHtml(r.scientificName)}) &rarr;
        </button>`).join('');
      return `
        <div class="card-slate rounded-3xl p-6 border-emerald-400/30">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-300">${escHtml(engineLabel)}</span>
            <span class="text-[11px] text-slate-400">Query: "${escHtml(q)}"</span>
          </div>
          <div class="text-sm text-slate-200 leading-relaxed mb-4">${formatted}</div>
          ${chips ? `<div class="flex flex-wrap gap-2 pt-3 border-t border-slate-700/60">${chips}</div>` : ''}
        </div>`;
    }

    // =========================================================================
    // 8. PHOTO ID (CAMERA, DRAG-DROP, QUALITY CHECK, TF.JS + GBIF VERIFICATION)
    // =========================================================================
    function loadScriptOnce(src) {
      return new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) return resolve();
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }

    async function ensureOnDeviceVision() {
      if (cocoModel && mobileNetModel) return true;
      if (!tfReadyPromise) {
        tfReadyPromise = (async () => {
          await loadScriptOnce('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js');
          await loadScriptOnce('https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js');
          await loadScriptOnce('https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js');
          [cocoModel, mobileNetModel] = await Promise.all([
            window.cocoSsd.load(),
            window.mobilenet.load({ version: 2, alpha: 1.0 })
          ]);
          return true;
        })();
      }
      return tfReadyPromise;
    }

    async function toggleCamera() {
      if (cameraStream) { stopCamera(); return; }
      try {
        cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const v = document.getElementById('camera-video');
        v.srcObject = cameraStream;
        document.getElementById('camera-panel').classList.remove('hidden');
        document.getElementById('camera-toggle-btn').textContent = 'Stop Camera';
      } catch {
        showToast('Camera permission denied or unavailable.');
      }
    }
    function stopCamera() {
      if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
      document.getElementById('camera-panel')?.classList.add('hidden');
      const btn = document.getElementById('camera-toggle-btn');
      if (btn) btn.textContent = 'Use Camera';
    }
    function captureCameraFrame() {
      const v = document.getElementById('camera-video');
      if (!v || !v.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      loadPreviewDataUrl(c.toDataURL('image/jpeg', 0.9));
      stopCamera();
    }

    function handlePhotoSelected(e) {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => loadPreviewDataUrl(ev.target.result);
      reader.readAsDataURL(file);
    }

    function loadPreviewDataUrl(dataUrl) {
      const img = document.getElementById('photo-preview');
      img.onload = () => {
        document.getElementById('photo-stage').classList.remove('hidden');
        document.getElementById('photo-drop-hint').classList.add('hidden');
        const overlay = document.getElementById('photo-overlay');
        overlay.width = img.naturalWidth;
        overlay.height = img.naturalHeight;
        overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
        checkPhotoQuality(img);
      };
      img.src = dataUrl;
      document.getElementById('photo-result').innerHTML = '';
    }

    function checkPhotoQuality(img) {
      const bar = document.getElementById('photo-quality-bar');
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += (data[i] * 0.299 + data[i+1] * 0.587 + data[i+2] * 0.114);
      const brightness = Math.round(sum / (64 * 64));
      const lowRes = img.naturalWidth < 220 || img.naturalHeight < 220;
      const dark = brightness < 45;
      bar.classList.remove('hidden');
      bar.innerHTML = `
        <span class="text-slate-300">Resolution: <strong class="text-white">${img.naturalWidth}&times;${img.naturalHeight}px</strong> &middot; Brightness: <strong class="text-white">${brightness}/255</strong></span>
        <span class="${(lowRes || dark) ? 'text-amber-300' : 'text-emerald-300'} font-bold">
          ${lowRes ? 'Low resolution warning' : dark ? 'Photo looks dark — brighter light improves accuracy' : 'Good image quality'}
        </span>`;
    }

    function drawDetections(detections, isRejected) {
      const overlay = document.getElementById('photo-overlay');
      const img = document.getElementById('photo-preview');
      if (!overlay || !img) return;
      overlay.width = img.naturalWidth;
      overlay.height = img.naturalHeight;
      const ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      const scale = Math.max(1, Math.round(overlay.width / 420));
      detections.forEach(d => {
        const [x, y, w, h] = d.bbox;
        const color = isRejected ? '#fb7185' : '#22d3ee';
        ctx.strokeStyle = color;
        ctx.lineWidth = 3 * scale;
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = color;
        ctx.font = `bold ${14 * scale}px Inter, sans-serif`;
        const label = `${d.class} (${Math.round(d.score * 100)}%)`;
        ctx.fillRect(x, Math.max(0, y - 22 * scale), ctx.measureText(label).width + 12 * scale, 22 * scale);
        ctx.fillStyle = '#03151e';
        ctx.fillText(label, x + 6 * scale, Math.max(16 * scale, y - 6 * scale));
      });
    }

    async function analyzeUploadedPhoto() {
      const img = document.getElementById('photo-preview');
      const out = document.getElementById('photo-result');
      const stage = document.getElementById('photo-stage');
      if (!img || stage.classList.contains('hidden')) {
        out.innerHTML = `<div class="p-4 rounded-2xl well-slate text-xs text-amber-200">Please upload or capture a photo first.</div>`;
        return;
      }

      const subjectLock = document.getElementById('photo-subject-lock').value;

      if (serverAiReady) {
        if (!chargeCredits(3, 'Cloud Photo ID')) return;
        out.innerHTML = `<div class="p-4 rounded-2xl well-slate text-xs text-cyan-200">Routing photo to dedicated Cloud Vision (${subjectLock === 'plant' ? 'Pl@ntNet Flora DB' : activeModel}) + GBIF Verification...</div>`;
        try {
          const res = await fetch(`${BACKEND_BASE}/api/vision/identify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: img.src, subject: subjectLock, model: activeModel })
          });
          if (!res.ok) throw new Error();
          const data = await res.json();
          if (!data.found) {
            out.innerHTML = `<div class="p-5 rounded-2xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200"><strong>Organism Not Found:</strong> ${escHtml(data.reason || 'Human, portrait, or non-biological subject rejected.')}</div>`;
            return;
          }
          renderPhotoCandidates([{ common: data.commonName || data.scientificName, sci: data.scientificName, conf: Math.round((data.confidence || 0.85) * 100) }], 'Dedicated Cloud Vision + GBIF Verified');
          return;
        } catch {
          refundCredits(3, 'Cloud Photo ID');
        }
      }

      out.innerHTML = `<div class="p-4 rounded-2xl well-slate text-xs text-cyan-200">Running on-device species guard (COCO-SSD + MobileNet v2) &amp; verifying candidates against GBIF Backbone...</div>`;
      try {
        await ensureOnDeviceVision();
        const cocoHits = await cocoModel.detect(img);

        const humanHit = cocoHits.find(h => h.class === 'person' && h.score >= 0.40);
        if (humanHit) {
          drawDetections([humanHit], true);
          out.innerHTML = `<div class="p-5 rounded-2xl bg-rose-950/45 border border-rose-500/45 text-xs text-rose-100"><strong>Organism Not Found (Human Rejected):</strong> Detected a human subject (${Math.round(humanHit.score * 100)}%). Tattva strictly excludes humans and portraits from wildlife species lookup.</div>`;
          return;
        }

        const directAnimals = cocoHits.filter(h => COCO_DIRECT_WILDLIFE[h.class] && h.score >= 0.45);
        if (directAnimals.length) {
          drawDetections(directAnimals, false);
          if (subjectLock === 'plant' || subjectLock === 'fungus') {
            out.innerHTML = `<div class="p-5 rounded-2xl bg-amber-950/40 border border-amber-400/40 text-xs text-amber-200"><strong>Subject Lock Mismatch:</strong> Detected an animal (<em>${escHtml(directAnimals[0].class)}</em>), but Subject Lock is set to <strong>${escHtml(subjectLock)}</strong>. Switch Subject Lock to <strong>Auto</strong> or <strong>Animal</strong>.</div>`;
            return;
          }
          const cands = directAnimals.map(a => ({
            common: COCO_DIRECT_WILDLIFE[a.class].common,
            sci: COCO_DIRECT_WILDLIFE[a.class].sci,
            conf: Math.round(a.score * 100)
          }));
          renderPhotoCandidates(cands, 'On-Device Wildlife Detector + GBIF Backbone (0 credits)');
          return;
        }

        const objectHit = subjectLock === 'auto'
  ? cocoHits.find(h => COCO_BLOCKED_CLASSES.has(h.class) && h.score >= 0.75)
  : null;
        if (objectHit) {
          drawDetections([objectHit], true);
          out.innerHTML = `<div class="p-5 rounded-2xl bg-rose-950/45 border border-rose-500/45 text-xs text-rose-100"><strong>Organism Not Found:</strong> Detected non-biological object "<strong>${escHtml(objectHit.class)}</strong>" (${Math.round(objectHit.score * 100)}%).</div>`;
          return;
        }

        const preds = await mobileNetModel.classify(img, 4);
        const valid = [];
        for (const p of preds) {
          const conf = Math.round(p.probability * 100);
          const primaryLabel = p.className.split(',')[0].trim();
          if (conf < 50 || NON_BIO_BLOCKLIST.test(primaryLabel)) continue;
          const verified = await resolveSingleOrganism(primaryLabel, true);
          if (!verified.found) continue;
          if (subjectLock !== 'auto' && verified.logicalKingdom.category.toLowerCase() !== subjectLock) continue;
          valid.push({ common: verified.commonName, sci: verified.scientificName, conf });
        }

        if (!valid.length) {
          out.innerHTML = `
            <div class="p-5 rounded-2xl bg-amber-950/35 border border-amber-400/35 text-xs text-amber-100">
              <strong>No Organism Confidently Detected:</strong> Confidence was below the 50% safety floor or did not pass GBIF biological verification. Try a closer, brighter shot (or connect the Vercel backend with Pl@ntNet + Flash-Lite for fine-grained flora &amp; aquatic species).
            </div>`;
          return;
        }
        renderPhotoCandidates(valid, 'On-Device Guard + GBIF Backbone Verification (0 credits)');
      } catch {
        out.innerHTML = `<div class="p-4 rounded-2xl bg-rose-950/40 border border-rose-500/35 text-xs text-rose-200">Could not initialize vision models in this browser environment.</div>`;
      }
    }

    function renderPhotoCandidates(candidates, sourceLabel) {
      const out = document.getElementById('photo-result');
      out.innerHTML = `
        <div class="p-5 rounded-2xl well-slate space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span class="font-bold uppercase tracking-wider text-emerald-300">Verified Candidate Matches</span>
            <span class="text-slate-400">${escHtml(sourceLabel)}</span>
          </div>
          ${candidates.map(c => `
            <div class="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/70 flex flex-wrap items-center justify-between gap-3">
              <div class="flex-1 min-w-[180px]">
                <div class="flex items-center justify-between text-xs mb-1">
                  <strong class="text-white">${escHtml(c.common)} <span class="italic text-cyan-300 font-normal">(${escHtml(c.sci)})</span></strong>
                  <span class="font-mono font-bold text-emerald-300">${c.conf}%</span>
                </div>
                <div class="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div class="h-full bg-gradient-to-r from-cyan-400 to-emerald-400" style="width:${Math.min(100, c.conf)}%"></div>
                </div>
              </div>
              <button type="button" onclick="runQuery('${escJsAttr(c.sci)}')" class="btn-primary px-4 py-1.5 rounded-full text-xs">Open Spotlight &rarr;</button>
            </div>`).join('')}
        </div>`;
    }

    // =========================================================================
    // 9. SEQUENCE LAB PRO (4 SEPARATE SPECIALIZED DATABASES)
    //    Local Exact Math + MyGene.info v3 + UniProtKB Swiss-Prot + NCBI ClinVar
    // =========================================================================
    function loadSampleSequence(key) {
      const s = SEQ_SAMPLES[key];
      if (!s) return;
      document.getElementById('seq-gene-input').value = s.gene;
      document.getElementById('seq-ref-input').value = s.ref;
      document.getElementById('seq-query-input').value = `>${s.gene}_sample\n${s.seq}`;
      runSequenceLab();
    }

    async function runSequenceLab() {
      const raw = document.getElementById('seq-query-input').value.trim();
      const refRaw = document.getElementById('seq-ref-input').value.trim();
      const geneQuery = document.getElementById('seq-gene-input').value.trim();
      const box = document.getElementById('seq-lab-result');
      if (!raw) {
        box.innerHTML = `<div class="p-4 rounded-2xl well-slate text-xs text-amber-200">Paste a FASTA or DNA sequence first, or click a sample button above.</div>`;
        return;
      }

      // Engine 1: 100% Deterministic Local DNA QC, Diffs, RevComp & Translation
      const clean = raw.replace(/^>.*$/gm,'').replace(/\s+/g,'').toUpperCase();
      const refClean = refRaw.replace(/^>.*$/gm,'').replace(/\s+/g,'').toUpperCase();
      const counts = { A:0, T:0, G:0, C:0, N:0 };
      const invalidChars = [...new Set([...clean].filter(c => !'ATGCN'.includes(c)))];
      for (const b of clean) if (b in counts) counts[b]++;
      const known = counts.A + counts.T + counts.G + counts.C;
      const gcPercent = known ? (((counts.G + counts.C) / known) * 100).toFixed(2) : '0.00';
      const atPercent = known ? (((counts.A + counts.T) / known) * 100).toFixed(2) : '0.00';

      const mutations = [];
      if (refClean) {
        const len = Math.max(clean.length, refClean.length);
        for (let i = 0; i < len; i++) {
          const r = refClean[i] || '-', a = clean[i] || '-';
          if (r !== a) mutations.push({ pos: i + 1, ref: r, alt: a });
        }
      }
      const qc = { length: clean.length, gcPercent, atPercent, counts, invalidChars, mutations };

      box.innerHTML = `<div class="p-4 rounded-2xl well-slate text-xs text-cyan-200">Querying 3 separate molecular databases: MyGene.info v3 + UniProtKB Swiss-Prot + NCBI ClinVar...</div>`;

      let geneInfo = null, uniprotEntry = null, clinvar = [];
      if (geneQuery) {
        const [mg, upHuman, cv] = await Promise.all([
          // Dedicated Gene DB: MyGene.info v3
          fetch(`https://mygene.info/v3/query?q=${encodeURIComponent(geneQuery)}&fields=symbol,name,summary,entrezgene,ensembl.gene&size=1`)
            .then(r => r.ok ? r.json() : null).catch(() => null),
          // Dedicated Protein DB: UniProtKB Swiss-Prot (Reviewed)
          fetch(`https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent('gene_exact:' + geneQuery + ' AND organism_id:9606 AND reviewed:true')}&size=1&format=json`)
            .then(r => r.ok ? r.json() : null).catch(() => null),
          // Dedicated Variant/Disease DB: NCBI ClinVar
          fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=clinvar&term=${encodeURIComponent(geneQuery + ' AND pathogenic[clinsig]')}&retmode=json&retmax=5`)
            .then(r => r.ok ? r.json() : null).catch(() => null)
        ]);

        if (mg?.hits?.[0]) geneInfo = mg.hits[0];

        let upRec = upHuman?.results?.[0] || null;
        if (!upRec) {
          const upAny = await fetch(`https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent('gene_exact:' + geneQuery + ' AND reviewed:true')}&size=1&format=json`)
            .then(r => r.ok ? r.json() : null).catch(() => null);
          upRec = upAny?.results?.[0] || null;
        }
        if (upRec) {
          const fnComment = (upRec.comments || []).find(c => c.commentType === 'FUNCTION')?.texts?.[0]?.value || '';
          uniprotEntry = {
            accession: upRec.primaryAccession,
            name: upRec.proteinDescription?.recommendedName?.fullName?.value || upRec.uniProtkbId,
            organism: upRec.organism?.scientificName || '',
            lengthAa: upRec.sequence?.length || null,
            molWeight: upRec.sequence?.molWeight || null,
            fn: fnComment,
            url: `https://www.uniprot.org/uniprotkb/${encodeURIComponent(upRec.primaryAccession)}/entry`,
            alphafoldUrl: `https://alphafold.ebi.ac.uk/entry/${encodeURIComponent(upRec.primaryAccession)}`
          };
        }

        const ids = cv?.esearchresult?.idlist || [];
        if (ids.length) {
          const sum = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=clinvar&id=${ids.join(',')}&retmode=json`)
            .then(r => r.ok ? r.json() : null).catch(() => null);
          clinvar = ids.map(id => {
            const rec = sum?.result?.[id];
            if (!rec) return null;
            return {
              title: rec.title || `ClinVar ${id}`,
              sig: rec.clinical_significance?.description || 'Reported',
              diseases: (rec.trait_set || []).map(t => t.trait_name).filter(Boolean).slice(0, 2),
              url: `https://www.ncbi.nlm.nih.gov/clinvar/variation/${id}/`
            };
          }).filter(Boolean);
        }
      }

      const revComp = clean.split('').reverse().map(b => ({ A: 'T', T: 'A', G: 'C', C: 'G', N: 'N' }[b] || b)).join('');
      const codonTable = {
        ATA:'I',ATC:'I',ATT:'I',ATG:'M',ACA:'T',ACC:'T',ACG:'T',ACT:'T',AAC:'N',AAT:'N',AAA:'K',AAG:'K',AGC:'S',AGT:'S',AGA:'R',AGG:'R',
        CTA:'L',CTC:'L',CTG:'L',CTT:'L',CCA:'P',CCC:'P',CCG:'P',CCT:'P',CAC:'H',CAT:'H',CAA:'Q',CAG:'Q',CGA:'R',CGC:'R',CGG:'R',CGT:'R',
        GTA:'V',GTC:'V',GTG:'V',GTT:'V',GCA:'A',GCC:'A',GCG:'A',GCT:'A',GAC:'D',GAT:'D',GAA:'E',GAG:'E',GGA:'G',GGC:'G',GGG:'G',GGT:'G',
        TCA:'S',TCC:'S',TCG:'S',TCT:'S',TTC:'F',TTT:'F',TTA:'L',TTG:'L',TAC:'Y',TAT:'Y',TAA:'*',TAG:'*',TGC:'C',TGT:'C',TGA:'*',TGG:'W'
      };
      let protein = '';
      for (let i = 0; i + 2 < clean.length; i += 3) protein += codonTable[clean.slice(i, i + 3)] || 'X';
      const pctOf = n => qc.length ? ((n / qc.length) * 100).toFixed(1) : '0.0';
      lastSequenceReport = { qc, geneQuery, geneInfo, uniprotEntry, clinvar, revComp, protein };

      box.innerHTML = `
        <div class="card-slate rounded-3xl p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-bold uppercase tracking-wider text-emerald-300">Exact Local DNA QC Engine (100% Deterministic)</span>
            <div class="flex flex-wrap gap-2">
              <button type="button" onclick="copyTextToClipboard('${escJsAttr(revComp)}', 'Reverse complement copied.')" class="px-3 py-1 rounded-full text-[11px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-cyan-200 transition">Copy RevComp</button>
              <button type="button" onclick="exportSequenceReport()" class="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 transition">Export .md</button>
            </div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="p-3 rounded-xl well-slate"><div class="text-[10px] uppercase text-slate-400 font-bold">Length</div><div class="text-lg font-mono font-bold text-white">${qc.length} bp</div></div>
            <div class="p-3 rounded-xl well-slate"><div class="text-[10px] uppercase text-slate-400 font-bold">GC Content</div><div class="text-lg font-mono font-bold text-emerald-300">${qc.gcPercent}%</div></div>
            <div class="p-3 rounded-xl well-slate"><div class="text-[10px] uppercase text-slate-400 font-bold">AT Content</div><div class="text-lg font-mono font-bold text-sky-300">${qc.atPercent}%</div></div>
            <div class="p-3 rounded-xl well-slate"><div class="text-[10px] uppercase text-slate-400 font-bold">Mutations</div><div class="text-lg font-mono font-bold text-amber-300">${qc.mutations.length}</div></div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
            ${[['A','bg-emerald-400',qc.counts.A],['T','bg-sky-400',qc.counts.T],['G','bg-amber-400',qc.counts.G],['C','bg-cyan-400',qc.counts.C]].map(([b,col,cnt]) => `
              <div class="p-2.5 rounded-xl well-slate">
                <div class="flex justify-between mb-1"><span class="font-bold text-white">${b}</span><span class="text-slate-300">${cnt} (${pctOf(cnt)}%)</span></div>
                <div class="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden"><div class="h-full ${col}" style="width:${pctOf(cnt)}%"></div></div>
              </div>`).join('')}
          </div>

          ${qc.invalidChars.length || qc.counts.N ? `<div class="p-3 rounded-xl bg-amber-950/40 border border-amber-400/35 text-xs text-amber-200">QC Warning: invalid bases [${escHtml(qc.invalidChars.join(', '))}] &middot; ambiguous N: ${qc.counts.N}</div>` : ''}
          ${qc.mutations.length ? `<div><div class="text-[10px] uppercase font-bold text-amber-300 mb-1.5">Detected Reference Differences</div><div class="flex flex-wrap gap-1.5">${qc.mutations.slice(0, 24).map(m => `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono bg-amber-400/15 border border-amber-400/30 text-amber-200">pos ${m.pos}: ${escHtml(m.ref)}&rarr;${escHtml(m.alt)}</span>`).join('')}</div></div>` : ''}
          ${protein ? `<div class="p-3.5 rounded-2xl well-slate"><div class="text-[11px] font-bold uppercase tracking-wider text-teal-300 mb-1">Translated Reading Frame (+1)</div><div class="text-xs font-mono text-cyan-100 break-all">${escHtml(protein)}</div></div>` : ''}

          <!-- Dedicated Gene DB: MyGene.info v3 -->
          ${geneInfo ? `
          <div class="p-4 rounded-2xl well-slate border-cyan-400/25">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div class="text-xs font-bold text-cyan-300">Gene Function &mdash; ${escHtml(geneInfo.symbol)}</div>
              <span class="db-pill">Dedicated DB: MyGene.info v3</span>
            </div>
            <p class="text-xs text-slate-200 leading-relaxed">${escHtml(geneInfo.summary || geneInfo.name)}</p>
          </div>` : ''}

          <!-- Dedicated Protein DB: UniProtKB Swiss-Prot -->
          ${uniprotEntry ? `
          <div class="p-4 rounded-2xl well-slate border-emerald-400/25">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div class="text-xs font-bold text-emerald-300">Reviewed Protein &mdash; ${escHtml(uniprotEntry.name)} (${escHtml(uniprotEntry.accession)})</div>
              <span class="db-pill">Dedicated DB: UniProtKB Swiss-Prot</span>
            </div>
            <div class="flex flex-wrap gap-2 text-[11px] font-mono text-slate-300 mb-2">
              ${uniprotEntry.organism ? `<span>Organism: <strong class="text-white italic">${escHtml(uniprotEntry.organism)}</strong></span>` : ''}
              ${uniprotEntry.lengthAa ? `<span>&middot; Length: <strong class="text-cyan-200">${uniprotEntry.lengthAa} aa</strong></span>` : ''}
              ${uniprotEntry.molWeight ? `<span>&middot; Mass: <strong class="text-amber-200">${(uniprotEntry.molWeight / 1000).toFixed(1)} kDa</strong></span>` : ''}
            </div>
            ${uniprotEntry.fn ? `<p class="text-xs text-slate-300 leading-relaxed mb-2.5">${escHtml(uniprotEntry.fn.slice(0, 320))}${uniprotEntry.fn.length > 320 ? '...' : ''}</p>` : ''}
            <div class="flex flex-wrap gap-2">
              <a href="${escHtml(uniprotEntry.url)}" target="_blank" rel="noopener" class="px-3 py-1 rounded-full text-[11px] font-bold well-slate text-emerald-200 hover:border-emerald-400/45">UniProtKB Entry &nearr;</a>
              <a href="${escHtml(uniprotEntry.alphafoldUrl)}" target="_blank" rel="noopener" class="px-3 py-1 rounded-full text-[11px] font-bold well-slate text-cyan-200 hover:border-cyan-400/45">AlphaFold 3D Structure &nearr;</a>
            </div>
          </div>` : ''}

          <!-- Dedicated Variant DB: NCBI ClinVar -->
          ${clinvar.length ? `
          <div class="p-4 rounded-2xl well-slate border-purple-400/25">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div class="text-xs font-bold text-purple-300">Associated Conditions (Non-Clinical Reference)</div>
              <span class="db-pill">Dedicated DB: NCBI ClinVar</span>
            </div>
            <ul class="space-y-1.5 text-xs">${clinvar.map(c => `<li><a href="${escHtml(c.url)}" target="_blank" rel="noopener" class="text-cyan-200 hover:underline font-semibold">${escHtml(c.title)}</a> <span class="text-slate-400">(${escHtml(c.sig)}${c.diseases.length ? ' &middot; ' + escHtml(c.diseases.join(', ')) : ''})</span></li>`).join('')}</ul>
          </div>` : ''}
        </div>`;
    }

    function copyTextToClipboard(text, msg) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast(msg || 'Copied.'); } catch { showToast('Copy unavailable.'); }
      document.body.removeChild(ta);
    }

    function exportSequenceReport() {
      if (!lastSequenceReport) return;
      const { qc, geneQuery, geneInfo, uniprotEntry, clinvar, revComp, protein } = lastSequenceReport;
      const md = [
        `# Tattva Sequence Report${geneQuery ? ' — ' + geneQuery : ''}`,
        `- Length: ${qc.length} bp | GC: ${qc.gcPercent}% | AT: ${qc.atPercent}% | Mutations: ${qc.mutations.length}`,
        revComp ? `\n## Reverse Complement\n\`\`\`\n${revComp}\n\`\`\`` : '',
        protein ? `\n## Translated Frame (+1)\n\`\`\`\n${protein}\n\`\`\`` : '',
        geneInfo ? `\n## Gene Function (MyGene.info v3 — ${geneInfo.symbol})\n${geneInfo.summary || geneInfo.name}` : '',
        uniprotEntry ? `\n## Reviewed Protein (UniProtKB Swiss-Prot — ${uniprotEntry.accession})\n${uniprotEntry.name} (${uniprotEntry.lengthAa || '?'} aa)\n${uniprotEntry.fn || ''}` : '',
        clinvar.length ? `\n## ClinVar Associations (NCBI ClinVar)\n${clinvar.map(c => `- ${c.title} (${c.sig}) — ${c.diseases.join(', ')}`).join('\n')}` : '',
        `\n*Educational reference only — not a clinical diagnosis.*`
      ].filter(Boolean).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
      a.download = `tattva-sequence-${(geneQuery || 'report').toLowerCase()}.md`;
      a.click();
      showToast('Sequence report exported.');
    }

    // =========================================================================
    // 10. MICROBES HUB, DUAL-DB DAILY NEWS, NOTEBOOK, COMPARE & CHATBOT
    // =========================================================================
    function renderMicrobeCatalog(cat) {
      const list = cat === 'All' ? CURATED_MICROBES : CURATED_MICROBES.filter(m => m.cat === cat);
      const grid = document.getElementById('microbe-catalog-grid');
      if (!grid) return;
      grid.innerHTML = list.map(m => `
        <div onclick="inspectMicrobe('${escJsAttr(m.name)}', '${escJsAttr(m.taxId)}')" class="card-slate cursor-pointer rounded-2xl p-4 flex flex-col justify-between hover:border-cyan-400/45 transition">
          <div>
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-400/25">${escHtml(m.cat)}</span>
              <span class="text-[10px] font-mono text-cyan-300/75">txid:${escHtml(m.taxId)}</span>
            </div>
            <h3 class="font-display font-bold text-white text-base italic">${escHtml(m.name)}</h3>
            <p class="text-[11px] text-amber-300/85 mb-1.5">${escHtml(m.gram)}</p>
            <p class="text-xs text-slate-300 leading-relaxed">${escHtml(m.bio)}</p>
          </div>
          <div class="mt-3 pt-2 border-t border-slate-700/50 text-[11px] font-bold text-cyan-300 flex justify-between">
            <span>Inspect Genome &amp; Proteome</span><span>&rarr;</span>
          </div>
        </div>`).join('');
    }

    async function inspectMicrobe(query, presetTaxId = null) {
      const loader = document.getElementById('microbe-loader');
      const box = document.getElementById('microbe-detail-container');
      if (!box) return;
      box.innerHTML = '';
      loader?.classList.remove('hidden');
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      try {
        let taxId = presetTaxId;
        if (!taxId) {
          const s = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=taxonomy&term=${encodeURIComponent(query)}&retmode=json`).then(r => r.ok ? r.json() : null);
          taxId = s?.esearchresult?.idlist?.[0] || null;
        }
        const [genomeRes, protRes, papersRes] = await Promise.all([
          taxId ? fetch(`https://api.ncbi.nlm.nih.gov/datasets/v2/genome/taxon/${encodeURIComponent(taxId)}/dataset_report?page_size=1`).then(r => r.ok ? r.json() : null).catch(() => null) : null,
          taxId ? fetch(`https://rest.uniprot.org/proteomes/search?query=taxonomy_id:${encodeURIComponent(taxId)}&size=1&format=json`).then(r => r.ok ? r.json() : null).catch(() => null) : null,
          fetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent('TITLE:"' + query + '"')}&format=json&pageSize=3`).then(r => r.ok ? r.json() : null).catch(() => null)
        ]);
        const rep = genomeRes?.reports?.[0];
        const bp = Number(rep?.assembly_stats?.total_sequence_length || 0);
        const sizeMb = bp ? (bp / 1e6).toFixed(2) + ' Mb' : 'See NCBI';
        const gc = rep?.assembly_stats?.gc_percent ? Number(rep.assembly_stats.gc_percent).toFixed(1) + '%' : 'See NCBI';
        const level = rep?.assembly_info?.assembly_level || 'Reference';
        const protCount = protRes?.results?.[0]?.proteinCount;
        const papers = papersRes?.resultList?.result || [];
        const curated = CURATED_MICROBES.find(m => m.name.toLowerCase() === query.toLowerCase());

        box.innerHTML = `
          <article class="card-slate rounded-3xl p-5 sm:p-7 border-sky-400/35">
            <div class="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-700/50 mb-4">
              <div>
                <div class="flex flex-wrap gap-2 mb-1.5">
                  ${taxId ? `<span class="px-2.5 py-0.5 rounded-full text-xs font-mono bg-sky-500/20 text-sky-200 border border-sky-400/30">NCBI Taxonomy: ${escHtml(taxId)}</span>` : ''}
                  ${curated ? `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-200 border border-emerald-400/30">${escHtml(curated.cat)}</span>` : ''}
                </div>
                <h2 class="font-display text-2xl sm:text-3xl font-black text-white italic">${escHtml(query)}</h2>
                <p class="text-xs text-slate-300 mt-1">${escHtml(curated?.bio || 'Live molecular profile pulled separately from NCBI Datasets v2, UniProt Proteomes & Europe PMC.')}</p>
              </div>
              <button type="button" onclick="runQuery('${escJsAttr(query)}')" class="btn-primary px-4 py-2 rounded-full text-xs">Open Full Spotlight &rarr;</button>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
              <div class="p-3 rounded-xl well-slate"><div class="text-[10px] uppercase text-slate-400 font-bold">Genome Size (Datasets v2)</div><div class="text-lg font-mono font-bold text-white">${escHtml(sizeMb)}</div></div>
              <div class="p-3 rounded-xl well-slate"><div class="text-[10px] uppercase text-slate-400 font-bold">GC Content (Datasets v2)</div><div class="text-lg font-mono font-bold text-emerald-300">${escHtml(gc)}</div></div>
              <div class="p-3 rounded-xl well-slate"><div class="text-[10px] uppercase text-slate-400 font-bold">Assembly Level</div><div class="text-base font-bold text-cyan-200">${escHtml(level)}</div></div>
              <div class="p-3 rounded-xl well-slate"><div class="text-[10px] uppercase text-slate-400 font-bold">Proteins (UniProt DB)</div><div class="text-lg font-mono font-bold text-amber-300">${protCount ? protCount.toLocaleString() : 'Indexed'}</div></div>
            </div>
            ${papers.length ? `<div class="pt-3 border-t border-slate-700/50"><div class="text-[11px] font-bold uppercase tracking-wider text-cyan-300 mb-2">Recent Papers &middot; Dedicated Europe PMC DB</div><div class="grid sm:grid-cols-3 gap-2">${papers.map(p => `<a href="${p.pmid ? 'https://pubmed.ncbi.nlm.nih.gov/' + p.pmid + '/' : 'https://europepmc.org/search?query=' + encodeURIComponent(p.title || query)}" target="_blank" rel="noopener" class="p-3 rounded-xl well-slate hover:border-cyan-400/40 text-xs text-slate-200 block"><div class="text-[10px] text-amber-300 font-bold mb-1">${escHtml(p.pubYear || 'Recent')}</div>${escHtml(stripHtml(p.title || '').slice(0, 85))}</a>`).join('')}</div></div>` : ''}
          </article>`;
      } catch {
        box.innerHTML = `<div class="card-slate rounded-3xl p-5 text-xs text-rose-300">Could not load live microbe metrics right now.</div>`;
      } finally {
        loader?.classList.add('hidden');
      }
    }

    function setNewsSource(src) {
      newsSource = src;
      document.getElementById('news-src-epmc').className = src === 'epmc'
        ? 'px-3.5 py-1.5 rounded-full text-xs font-bold bg-cyan-500/20 border border-cyan-400/40 text-cyan-200'
        : 'px-3.5 py-1.5 rounded-full text-xs font-semibold well-slate text-slate-300 hover:text-white';
      document.getElementById('news-src-crossref').className = src === 'crossref'
        ? 'px-3.5 py-1.5 rounded-full text-xs font-bold bg-cyan-500/20 border border-cyan-400/40 text-cyan-200'
        : 'px-3.5 py-1.5 rounded-full text-xs font-semibold well-slate text-slate-300 hover:text-white';
      loadDailyNews(lastNewsTopic);
    }

    async function loadDailyNews(topic = lastNewsTopic) {
      lastNewsTopic = topic;
      const grid = document.getElementById('news-grid');
      grid.innerHTML = `<div class="col-span-full text-center text-xs text-cyan-200 py-8">Loading live articles from ${newsSource === 'epmc' ? 'Europe PMC' : 'Crossref DOI Registry'}...</div>`;
      try {
        if (newsSource === 'crossref') {
          const d = await fetch(`https://api.crossref.org/works?query=${encodeURIComponent(topic)}&filter=type:journal-article&sort=published&order=desc&rows=6`).then(r => r.json());
          const items = d?.message?.items || [];
          grid.innerHTML = items.map(it => {
            const title = (it.title && it.title[0]) || 'Peer-reviewed biological study';
            const journal = (it['container-title'] && it['container-title'][0]) || 'Journal';
            const year = it.issued?.['date-parts']?.[0]?.[0] || 'Recent';
            const url = it.URL || (it.DOI ? `https://doi.org/${it.DOI}` : '#');
            return `
              <a href="${escHtml(url)}" target="_blank" rel="noopener" class="card-slate rounded-2xl p-4 block hover:border-cyan-400/40 transition">
                <div class="flex items-center justify-between gap-2 text-[10px] font-bold text-amber-300 mb-1.5">
                  <span>${escHtml(year)} &middot; ${escHtml(journal.slice(0, 32))}</span>
                  <span class="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-200">Crossref DOI</span>
                </div>
                <h3 class="font-display font-bold text-white text-sm leading-snug mb-1.5">${escHtml(stripHtml(title))}</h3>
                <p class="text-[11px] font-mono text-slate-400 truncate">DOI: ${escHtml(it.DOI || 'Verified')}</p>
              </a>`;
          }).join('');
        } else {
          const epmcQuery = topic.split(/\s+/).join(' OR ');
          const d = await fetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent('(' + epmcQuery + ') SORT_DATE:y')}&format=json&pageSize=6`).then(r => r.json());
          const list = d?.resultList?.result || [];
          grid.innerHTML = list.map(p => `
            <a href="${p.pmid ? 'https://pubmed.ncbi.nlm.nih.gov/' + p.pmid + '/' : 'https://europepmc.org/search?query=' + encodeURIComponent(p.title || '')}" target="_blank" rel="noopener" class="card-slate rounded-2xl p-4 block hover:border-cyan-400/40 transition">
              <div class="flex items-center justify-between gap-2 text-[10px] font-bold text-amber-300 mb-1.5">
                <span>${escHtml(p.pubYear || 'Recent')} &middot; ${escHtml((p.journalTitle || 'Journal').slice(0, 30))}</span>
                <span class="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-200">Europe PMC</span>
              </div>
              <h3 class="font-display font-bold text-white text-sm leading-snug mb-1.5">${escHtml(stripHtml(p.title || ''))}</h3>
              <p class="text-[11px] text-slate-400">${escHtml(stripHtml(p.abstractText || 'Open-access biological discovery.').slice(0, 165))}...</p>
            </a>`).join('');
        }
      } catch {
        grid.innerHTML = `<div class="col-span-full text-center text-xs text-rose-300">Could not load articles from selected database.</div>`;
      }
    }

    function saveToNotebook(commonName, scientificName, taxId) {
      if (!notebook.some(n => n.scientificName === scientificName)) {
        notebook.unshift({ commonName, scientificName, taxId });
        localStorage.setItem('tattva_notebook_v4', JSON.stringify(notebook));
        renderNotebook();
      }
      toggleNotebook(true);
      showToast('Saved to Field Notebook.');
    }
    function exportNotebook() {
      if (!notebook.length) { showToast('Notebook is empty.'); return; }
      const md = `# Tattva Field Notebook\n\n` + notebook.map(n => `- **${n.commonName}** (*${n.scientificName}*)${n.taxId ? ' — NCBI TaxID: ' + n.taxId : ''}`).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
      a.download = 'tattva-field-notebook.md';
      a.click();
      showToast('Field Notebook exported.');
    }
    function renderNotebook() {
      const c = document.getElementById('notebook-count');
      const l = document.getElementById('notebook-list');
      if (c) c.textContent = notebook.length;
      if (!l) return;
      l.innerHTML = notebook.length
        ? notebook.map((n, i) => `
            <div class="p-3 rounded-xl well-slate flex items-center justify-between gap-2">
              <div class="cursor-pointer" onclick="toggleNotebook(false); runQuery('${escJsAttr(n.scientificName)}')">
                <div class="font-bold text-white">${escHtml(n.commonName)}</div>
                <div class="italic text-cyan-300 text-[11px]">${escHtml(n.scientificName)}</div>
              </div>
              <button type="button" onclick="notebook.splice(${i},1); localStorage.setItem('tattva_notebook_v4',JSON.stringify(notebook)); renderNotebook();" class="text-rose-300 hover:text-rose-200 text-[11px]">Remove</button>
            </div>`).join('')
        : `<p class="text-slate-400 text-center mt-8">No saved organisms yet.</p>`;
    }
    function toggleNotebook(open) { document.getElementById('notebook-drawer')?.classList.toggle('translate-x-full', !open); }
    function openCompareModal() { document.getElementById('compare-modal')?.classList.remove('hidden'); }
    function closeCompareModal() { document.getElementById('compare-modal')?.classList.add('hidden'); }
    function openCreditsModal() { updateCreditsUI(); document.getElementById('credits-modal')?.classList.remove('hidden'); }
    function closeCreditsModal() { document.getElementById('credits-modal')?.classList.add('hidden'); }
    function sendToCompare(sciName) {
      openCompareModal();
      const slot = !compareSlots[1] ? 1 : 2;
      document.getElementById(`cmp-input-${slot}`).value = sciName;
      loadCompareSlot(slot);
    }

    async function loadCompareSlot(n) {
      const q = document.getElementById(`cmp-input-${n}`)?.value.trim();
      if (!q) return;
      const box = document.getElementById(`cmp-slot-${n}`);
      box.innerHTML = `<span class="text-xs text-cyan-300">Resolving ${escHtml(q)} across GBIF, COL &amp; iNaturalist...</span>`;
      const d = await resolveSingleOrganism(q);
      compareSlots[n] = d;
      if (!d.found) { box.innerHTML = `<span class="text-xs text-amber-300">Organism not found.</span>`; return; }
      box.className = 'p-4 rounded-2xl well-slate';
      box.innerHTML = `
        <div class="flex items-center gap-3 mb-2">
          ${d.photos[0] ? `<img src="${escHtml(d.photos[0])}" class="w-12 h-12 rounded-xl object-cover border border-slate-700" alt="${escHtml(d.commonName)}" />` : ''}
          <div>
            <h4 class="font-display font-bold text-white text-lg leading-tight">${escHtml(d.commonName)}</h4>
            <p class="text-xs italic text-cyan-300">${escHtml(d.scientificName)}</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5 mb-2 text-[10px]">
          <span class="px-2 py-0.5 rounded-full border ${d.logicalKingdom.badgeClass}">${escHtml(d.logicalKingdom.category)}</span>
          ${d.iucnBadge ? `<span class="px-2 py-0.5 rounded-full border ${d.iucnBadge.cls}">${escHtml(d.iucnBadge.label)}</span>` : ''}
          ${d.ncbiTaxId ? `<span class="px-2 py-0.5 rounded-full font-mono bg-sky-500/15 text-sky-300">TaxID: ${escHtml(d.ncbiTaxId)}</span>` : ''}
        </div>
        <p class="text-xs text-slate-300 leading-relaxed mb-2">${escHtml(d.description.slice(0, 175))}...</p>
        <button type="button" onclick="closeCompareModal(); runQuery('${escJsAttr(d.scientificName)}')" class="text-[11px] font-bold text-cyan-300 hover:underline">Open Full Spotlight &rarr;</button>`;

      const diffBox = document.getElementById('cmp-diff-box');
      if (diffBox && compareSlots[1]?.found && compareSlots[2]?.found) {
        const a = compareSlots[1], b = compareSlots[2];
        const rows = [
          ['Kingdom (GBIF)', a.taxonomy?.kingdom || a.logicalKingdom.category, b.taxonomy?.kingdom || b.logicalKingdom.category],
          ['Class / Order (GBIF)', `${a.taxonomy?.class || '—'} / ${a.taxonomy?.order || '—'}`, `${b.taxonomy?.class || '—'} / ${b.taxonomy?.order || '—'}`],
          ['Family (GBIF)', a.taxonomy?.family || '—', b.taxonomy?.family || '—'],
          ['IUCN Status (iNaturalist)', a.iucnBadge?.label || 'Not Evaluated', b.iucnBadge?.label || 'Not Evaluated'],
          ['Field Sightings (iNaturalist)', a.observations.toLocaleString(), b.observations.toLocaleString()],
          ['NCBI TaxID', a.ncbiTaxId || '—', b.ncbiTaxId || '—']
        ];
        diffBox.classList.remove('hidden');
        diffBox.innerHTML = `
          <div class="font-display font-bold text-cyan-300 mb-2">Multi-Database Comparison Matrix</div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead><tr class="border-b border-slate-700 text-slate-400"><th class="py-1.5 pr-3">Field / Database</th><th class="py-1.5 pr-3 text-white">${escHtml(a.commonName)}</th><th class="py-1.5 text-white">${escHtml(b.commonName)}</th></tr></thead>
              <tbody>${rows.map(([k, v1, v2]) => `<tr class="border-b border-slate-800/80"><td class="py-1.5 pr-3 text-slate-400">${escHtml(k)}</td><td class="py-1.5 pr-3 text-cyan-100">${escHtml(v1)}</td><td class="py-1.5 text-emerald-100">${escHtml(v2)}</td></tr>`).join('')}</tbody>
            </table>
          </div>`;
      }
    }

    function toggleChatWidget(open) {
      document.getElementById('chat-widget')?.classList.toggle('hidden', !open);
      document.getElementById('chat-fab')?.classList.toggle('hidden', open);
    }
    function sendChatQuick(text) {
      document.getElementById('chat-input').value = text;
      handleChatSubmit({ preventDefault() {} });
    }
    async function handleChatSubmit(e) {
      e.preventDefault();
      const inp = document.getElementById('chat-input');
      const msg = inp.value.trim();
      if (!msg) return;
      inp.value = '';
      const box = document.getElementById('chat-messages');
      box.insertAdjacentHTML('beforeend', `<div class="p-2.5 rounded-2xl bg-cyan-500/20 border border-cyan-400/30 text-cyan-50 ml-6">${escHtml(msg)}</div>`);

      if (/gc\s*content/i.test(msg)) {
        box.insertAdjacentHTML('beforeend', `<div class="p-2.5 rounded-2xl well-slate text-slate-200 mr-6"><strong>GC Content</strong> is computed locally with 100% mathematical precision: <code>(G+C)/(A+T+G+C) &times; 100</code>. Open <strong>Sequence Lab</strong> to query MyGene.info, UniProtKB Swiss-Prot &amp; NCBI ClinVar together.</div>`);
      } else {
        const vs = msg.match(/([a-zA-Z.\s]+?)\s+(?:vs\.?|versus)\s+([a-zA-Z.\s]+)/i);
        if (vs) {
          const [a, b] = await Promise.all([resolveSingleOrganism(vs[1]), resolveSingleOrganism(vs[2])]);
          if (a.found && b.found) {
            box.insertAdjacentHTML('beforeend', `<div class="p-2.5 rounded-2xl well-slate text-slate-200 mr-6"><strong>${escHtml(a.commonName)}</strong> (<em>${escHtml(a.scientificName)}</em>, ${escHtml(a.taxonomy?.family || a.logicalKingdom.category)}) vs <strong>${escHtml(b.commonName)}</strong> (<em>${escHtml(b.scientificName)}</em>, ${escHtml(b.taxonomy?.family || b.logicalKingdom.category)}).</div>`);
          } else {
            box.insertAdjacentHTML('beforeend', `<div class="p-2.5 rounded-2xl well-slate text-slate-300 mr-6">Could not match both species for comparison. Try <em>Tiger vs Cheetah</em>.</div>`);
          }
        } else {
          const subject = extractSubjectFromQuestion(msg);
          const d = await resolveSingleOrganism(subject || msg);
          const reply = d.found
            ? (isSimpleQuestion(msg)
                ? escHtml(answerSimpleQuestionLocally(msg, d))
                : `<strong>${escHtml(d.commonName)}</strong> (<em>${escHtml(d.scientificName)}</em>)${d.iucnBadge ? ' &middot; ' + escHtml(d.iucnBadge.label) : ''}. ${escHtml(d.description.slice(0, 170))}...`)
            : `No living organism matched "${escHtml(msg)}". Try <em>Rose</em>, <em>Cobra</em>, <em>King Cobra</em>, <em>Tiger</em>, or <em>Is rose a fruit?</em>`;
          const formattedReply = reply
             .replace(/\n/g, '<br>')
            .replace(/\*\*(.+?)\*\*/g, '<strong class="text-white">$1</strong>')
            .replace(/\*(.+?)\*/g, '<em class="text-cyan-200">$1</em>');
          box.insertAdjacentHTML('beforeend', d.found
            ? `<div class="p-2.5 rounded-2xl well-slate text-slate-200 mr-6">${formattedReply} <button type="button" onclick="runQuery('${escJsAttr(d.scientificName)}')" class="text-cyan-300 underline ml-1">Open ${escHtml(d.commonName)}</button></div>`
            : `<div class="p-2.5 rounded-2xl well-slate text-slate-300 mr-6">${formattedReply}</div>`);
        }
      }
      box.scrollTop = box.scrollHeight;
    }

    // =========================================================================
    // 11. DRAG & DROP + KEYBOARD SHORTCUTS + INITIALIZATION
    // =========================================================================
    document.addEventListener('DOMContentLoaded', () => {
      const dz = document.getElementById('photo-dropzone');
      if (dz) {
        ['dragenter','dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drop-active'); }));
        ['dragleave','drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drop-active'); }));
        dz.addEventListener('drop', e => {
          const file = e.dataTransfer?.files?.[0];
          if (file && file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = ev => loadPreviewDataUrl(ev.target.result);
            reader.readAsDataURL(file);
          }
        });
      }

      document.getElementById('microbe-search-form')?.addEventListener('submit', e => {
        e.preventDefault();
        const q = document.getElementById('microbe-search-input')?.value.trim();
        if (q) inspectMicrobe(q);
      });

      document.addEventListener('keydown', e => {
        if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
          e.preventDefault();
          if (activeView !== 'discover') switchView('discover');
          document.getElementById('search-input')?.focus();
        } else if (e.key === 'Escape') {
          closeCompareModal();
          closeCreditsModal();
          closeDbMatrixModal();
          toggleNotebook(false);
          toggleChatWidget(false);
        }
      });

      if (localStorage.getItem('tattva_user_email')) {
        enterApp(localStorage.getItem('tattva_user_email'));
      }
    });
