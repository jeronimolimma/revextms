// IMPORTAÇÃO DOS MÓDULOS FIREBASE (SDK v9+)
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-analytics.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, addDoc, getDocs, onSnapshot, query, doc, deleteDoc, updateDoc, orderBy, where } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";

// CONFIGURAÇÃO DO SEU PROJETO REVE XTMS
const firebaseConfig = {
    apiKey: "AIzaSyD_m07vGnlYwEE_Y2dMEyZ9MDYmTCyNOTc",
    authDomain: "revextms.firebaseapp.com",
    projectId: "revextms",
    storageBucket: "revextms.firebasestorage.app",
    messagingSenderId: "691050257981",
    appId: "1:691050257981:web:459647ddf0b2183a865454",
    measurementId: "G-PMJ5SRPXYG"
};

// Inicialização
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const auth = getAuth(app);

// Inicialização moderna do Firestore com cache persistente multi-aba
const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

// --- VARIÁVEIS DE ESTADO E ELEMENTOS ---
let fretes = [];
let clientes = [];
let editandoId = null;
let editandoClienteId = null;
let recordLucro = parseFloat(localStorage.getItem('recordLucro')) || 0;
let fretePaginaAtual = 1;
let extratoPaginaAtual = 1;
const freteRegistrosPorPagina = 5; // Definido para 5 envios por página

const freteForm = document.getElementById('freteForm');
const clienteForm = document.getElementById('clienteForm');
const listaFretes = document.getElementById('listaFretes');
const clienteSelect = document.getElementById('clienteSelect');
const btnSalvarFrete = document.getElementById('btnSalvarFrete');
const btnCancelarEdicao = document.getElementById('btnCancelarEdicao');
const docInput = document.getElementById('docCliente');
const importarFileInput = document.getElementById('importarFile');
const btnSalvarCliente = document.getElementById('btnSalvarCliente');
const btnCancelarEdicaoCliente = document.getElementById('btnCancelarEdicaoCliente');

let unsubFretes = null;
let unsubClientes = null;

// --- FUNÇÕES DE INTERFACE (MOVIDAS PARA O TOPO PARA GARANTIR DISPONIBILIDADE) ---
window.toggleMenu = () => {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.querySelector('.sidebar-overlay');
    if (sidebar && overlay) {
        sidebar.classList.toggle('mobile-active');
        overlay.classList.toggle('active');
    }
};

// --- GERENCIAMENTO DE TEMA (LIGHT/DARK) ---
window.toggleTheme = () => {
    const isLight = document.body.classList.toggle('light-mode');
    localStorage.setItem('revex_theme', isLight ? 'light' : 'dark');
    
    const icon = document.querySelector('#themeToggle i');
    if (icon) {
        icon.className = isLight ? 'fas fa-moon' : 'fas fa-sun';
    }
};

window.toggleSidebarCollapse = () => {
    const sidebar = document.querySelector('.sidebar');
    const isCollapsed = sidebar.classList.toggle('collapsed');
    localStorage.setItem('revex_sidebar_collapsed', isCollapsed);
};

window.logout = () => signOut(auth);

window.togglePasswordVisibility = () => {
    const passInput = document.getElementById('loginPassword');
    const icon = document.getElementById('togglePassword');
    if (passInput.type === 'password') {
        passInput.type = 'text';
        icon.classList.replace('fa-eye', 'fa-eye-slash');
    } else {
        passInput.type = 'password';
        icon.classList.replace('fa-eye-slash', 'fa-eye');
    }
};

window.recuperarSenha = async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    if (!email) {
        alert("Por favor, digite seu e-mail para recuperar a senha.");
        return;
    }
    try {
        await sendPasswordResetEmail(auth, email);
        window.showToast("E-mail de recuperação enviado!", "success");
    } catch (error) {
        console.error("Erro ao recuperar senha:", error);
        alert("Erro: " + error.message);
    }
};

window.recarregarDados = () => {
    window.showToast("Sincronizando com o servidor...", "info");
    syncCloudData();
};

window.handleAuth = async () => {
    const emailInput = document.getElementById('loginEmail');
    const email = emailInput.value;
    const pass = document.getElementById('loginPassword').value;
    const errorEl = document.getElementById('authError');
    const btnLogin = document.getElementById('btnLogin');
    const rememberMe = document.getElementById('rememberMe').checked;
    
    try {
        if (errorEl) errorEl.style.display = "none";
        btnLogin.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Autenticando...`;
        btnLogin.disabled = true;
        await signInWithEmailAndPassword(auth, email, pass);
        
        if (rememberMe) {
            localStorage.setItem('revex_saved_email', email);
        } else {
            localStorage.removeItem('revex_saved_email');
        }

    } catch (error) {
        console.error("Erro de Autenticação:", error.code);
        const errorMap = {
            'auth/user-not-found': "Usuário não encontrado",
            'auth/wrong-password': "Senha incorreta",
            'auth/invalid-email': "E-mail inválido",
            'auth/too-many-requests': "Acesso bloqueado (muitas tentativas)"
        };
        if (errorEl) {
            errorEl.innerText = `Acesso negado: ${errorMap[error.code] || "Erro de conexão"}`;
            errorEl.style.display = "block";
        }
    } finally {
        btnLogin.innerHTML = `<i class="fas fa-plug"></i> Inicializar conexão`;
        btnLogin.disabled = false;
    }
};

function syncCloudData() {
    if (!auth.currentUser) return;
    const userId = auth.currentUser.uid;

    if (unsubFretes) unsubFretes();
    if (unsubClientes) unsubClientes();

    const qFretes = query(collection(db, "fretes"), where("userId", "==", userId), orderBy("timestamp", "desc"));
    unsubFretes = onSnapshot(qFretes, (snapshot) => {
        fretes = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        window.renderizarFretes();
        window.atualizarFinanceiro();
        window.renderizarGestaoContas();
        window.atualizarContagemStatus();
        triggerSyncVisual(); // Dispara o efeito de brilho
    }, (error) => {
        console.error("Erro no sincronismo:", error);
        if (error.code === 'failed-precondition' && listaFretes) {
            const match = error.message.match(/https:\/\/console\.firebase\.google\.com[^\s]+/);
            const indexUrl = match ? match[0] : "";
            listaFretes.innerHTML = `<tr><td colspan="11" style="text-align: center; padding: 40px; color: #ff4444;">
                ⚠️ O Google exige um índice para mostrar esta lista. <a href="${indexUrl}" target="_blank" style="color: #ADE8F4; text-decoration: underline; font-weight: bold;">Clique aqui para ativar</a>.
            </td></tr>`;
        }
    });

    const qClientes = query(collection(db, "clientes"), where("userId", "==", userId));
    unsubClientes = onSnapshot(qClientes, (snapshot) => {
        clientes = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        window.renderizarClientes();
        preencherSelectClientes();
        triggerSyncVisual(); // Dispara o efeito de brilho
    });
}

// --- FILTRAGEM E CONTAGEM DE STATUS ---
window.toggleStatusFilter = (btn) => {
    btn.classList.toggle('active');
    window.renderizarFretes();
};

window.atualizarContagemStatus = () => {
    const chips = document.querySelectorAll('.status-chip');
    chips.forEach(chip => {
        const status = chip.dataset.status;
        const count = fretes.filter(f => f.status === status).length;
        chip.innerHTML = `${status} <span class="chip-count">${count}</span>`;
    });
};

// Função para disparar o efeito visual de sincronização (brilho na borda)
function triggerSyncVisual() {
    const content = document.querySelector('.content');
    if (content) {
        content.classList.add('sync-flash');
        setTimeout(() => content.classList.remove('sync-flash'), 800);
    }
}

// Função para reproduzir o som de alerta
window.playNotificationSound = () => {
    const audio = new Audio(somNotificacao);
    audio.play().catch(e => console.log("Interação do usuário necessária para tocar som."));
};

// --- SISTEMA DE NOTIFICAÇÃO (TOAST) ---
window.showToast = (msg, type = 'success') => {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    const icons = {
        success: 'fa-check-circle',
        error: 'fa-exclamation-circle',
        warning: 'fa-exclamation-triangle',
        info: 'fa-sync-alt'
    };

    toast.innerHTML = `
        <div class="toast-content">
            <i class="fas ${icons[type] || icons.success}"></i>
            <span>${msg}</span>
        </div>
        <div class="toast-progress"></div>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('hiding');
        setTimeout(() => toast.remove(), 500);
    }, 4000);
};

// --- MÁSCARA DE MOEDA EM TEMPO REAL ---
window.handleInputMoeda = (e) => {
    let value = e.target.value.replace(/\D/g, "");
    
    // Permite que o campo fique vazio se o usuário apagar tudo
    if (!value) {
        e.target.value = "";
        return;
    }

    // Converte para decimal e formata no padrão BRL
    e.target.value = (parseFloat(value) / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });
};

const parseMoeda = (valorStr) => {
    if (!valorStr) return 0;
    return parseFloat(valorStr.replace(/[^\d,]/g, '').replace(',', '.')) || 0;
};

// --- GERADOR DE CÓDIGO DE RASTREIO CURTO ---
const gerarCodigoRastreio = async () => {
    let codigo;
    let existe = true;
    
    // Loop que continua até encontrar um código que não existe no banco
    while (existe) {
        const numeroAleatorio = Math.floor(100000 + Math.random() * 900000); // 6 dígitos: 100.000 a 999.999
        codigo = `RX-${numeroAleatorio}`;
        
        const q = query(collection(db, "fretes"), where("codigoRastreio", "==", codigo));
        const querySnapshot = await getDocs(q);
        
        if (querySnapshot.empty) {
            existe = false;
        }
    }
    return codigo;
};

// --- CONFIGURAÇÃO DE CATEGORIAS DE CUSTO ---
const categoriasCusto = ["Reentrega", "Entrega", "Coleta 1", "Coleta 2", "Coleta 3", "Serviço aereo", "Serviço rodoviario", "Outros"];
const categoriasComTransportadora = ["Reentrega", "Entrega", "Coleta 1", "Coleta 2", "Coleta 3", "Serviço aereo", "Serviço rodoviario"];

// --- GERENCIADOR DE CUSTOS MÚLTIPLOS ---
window.adicionarLinhaCusto = (descricao = '', valor = '', detalhe = '', transportadora = '', pago = false) => {
    const container = document.getElementById('containerCustos');
    const row = document.createElement('div');
    row.className = 'custo-row';
    
    const optionsHtml = categoriasCusto.map(cat => 
        `<option value="${cat}" ${descricao === cat ? 'selected' : ''}>${cat}</option>`
    ).join('');

    row.innerHTML = `
        <input type="checkbox" class="custo-pago" ${pago ? 'checked' : ''} title="Marcar como pago">
        <select class="custo-desc" required>
            <option value="" disabled ${!descricao ? 'selected' : ''}>Tipo de Custo...</option>
            ${optionsHtml}
        </select>
        <input type="text" class="custo-transportadora" placeholder="Transportadora..." value="${transportadora}">
        <input type="text" class="custo-detalhe" placeholder="Especifique o custo..." value="${detalhe}">
        <input type="text" class="custo-val" placeholder="R$ 0,00" value="${valor}" required>
        <button type="button" class="btn-remove-custo" onclick="this.parentElement.remove()"><i class="fas fa-trash"></i></button>
    `;

    const select = row.querySelector('.custo-desc');
    const detalheInput = row.querySelector('.custo-detalhe');
    const transportadoraInput = row.querySelector('.custo-transportadora');

    // Lógica para mostrar/esconder campos condicionais
    const toggleConditionalFields = () => {
        const selectedCategory = select.value;

        // Toggle detalhe field for 'Outros'
        detalheInput.style.display = selectedCategory === 'Outros' ? 'block' : 'none';
        detalheInput.required = selectedCategory === 'Outros';

        // Toggle transportadora field for specific service categories
        const needsTransportadora = categoriasComTransportadora.includes(selectedCategory);
        transportadoraInput.style.display = needsTransportadora ? 'block' : 'none';
        transportadoraInput.required = needsTransportadora;
    };

    select.addEventListener('change', toggleConditionalFields);
    toggleConditionalFields(); // Executa na criação (importante para edição)

    const valorInput = row.querySelector('.custo-val');
    valorInput.addEventListener('input', window.handleInputMoeda);

    container.appendChild(row);
};

const calcularTotalCustos = (lista) => lista.reduce((sum, c) => sum + (parseFloat(c.valor) || 0), 0);

// Cadastro de Fretes
if (freteForm) {
    freteForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const origem = document.getElementById('origem').value;
        const destino = document.getElementById('destino').value;
    const destinatario = document.getElementById('destinatario').value;
    const valor = parseMoeda(document.getElementById('valor').value);
    
    // Coleta todos os custos da lista
    const custoElements = document.querySelectorAll('.custo-row');
    const custosArray = Array.from(custoElements).map(row => ({
        descricao: row.querySelector('.custo-desc').value,
        valor: parseMoeda(row.querySelector('.custo-val').value),
        detalhe: row.querySelector('.custo-detalhe').value || "",
        transportadora: row.querySelector('.custo-transportadora').value || "",
        pago: row.querySelector('.custo-pago').checked
    }));

    const dataVencimento = document.getElementById('dataVencimento').value;
    const previsaoEntrega = document.getElementById('previsaoEntrega').value;
    const dataEntrega = document.getElementById('dataEntrega').value;
    const cte = document.getElementById('cte').value;
    const status = document.getElementById('status').value;
    const obsInicial = document.getElementById('obsInicial').value;
    const pagoTerceiro = document.getElementById('pagoTerceiro').checked;
    const cobradoCliente = document.getElementById('cobradoCliente').checked;
    const cliente = clienteSelect.value;

    try {
        btnSalvarFrete.disabled = true;
        btnSalvarFrete.innerHTML = `<i class="fas fa-spinner fa-spin"></i> PROCESSANDO...`;
        const isEdit = !!editandoId;

        if (editandoId) {
            const freteRef = doc(db, "fretes", editandoId);
            const freteAtual = fretes.find(f => f.id === editandoId);
            // Se o frete antigo não tiver código, gera um agora
            const codigoParaSalvar = freteAtual.codigoRastreio || await gerarCodigoRastreio();
            
            await updateDoc(freteRef, {
                cliente: cliente || "Não informado", 
                destinatario, origem, destino, valor, custos: custosArray, dataVencimento, previsaoEntrega, dataEntrega, cte, status, pagoTerceiro, cobradoCliente,
                codigoRastreio: codigoParaSalvar,
                rota: `${origem} -> ${destino}`
            });
            editandoId = null;
            btnSalvarFrete.innerHTML = `<i class="fas fa-plus-circle"></i> Cadastrar Frete`;
            btnCancelarEdicao.style.display = "none";
        } else {
            fretePaginaAtual = 1;
            const novoCodigo = await gerarCodigoRastreio();
            await addDoc(collection(db, "fretes"), {
                userId: auth.currentUser.uid,
                timestamp: Date.now(),
                data: new Date().toLocaleDateString('pt-BR'),
                codigoRastreio: novoCodigo,
                cliente: cliente || "Não informado", destinatario, origem, destino, valor, custos: custosArray, dataVencimento, previsaoEntrega, dataEntrega, cte, status,
                pagoTerceiro, cobradoCliente,
                historico: [{ 
                    status: status, 
                    data: new Date().toLocaleString('pt-BR'), 
                    msg: obsInicial.trim() !== "" ? obsInicial : "Carga inicializada no sistema",
                    isCustom: obsInicial.trim() !== "" 
                }],
                rota: `${origem} -> ${destino}`
            });
        }
        window.showToast(isEdit ? "ALTERAÇÕES SALVAS NA NUVEM" : "NOVO FRETE LANÇADO COM SUCESSO");
        freteForm.reset();
        document.getElementById('containerCustos').innerHTML = '';
    } catch (error) {
        console.error("Erro ao salvar frete:", error);
        alert("Erro ao salvar: " + error.message);
    } finally {
        btnSalvarFrete.disabled = false;
        if (!editandoId) btnSalvarFrete.innerHTML = `<i class="fas fa-plus-circle"></i> Cadastrar Frete`;
        else btnSalvarFrete.innerHTML = `<i class="fas fa-save"></i> Salvar Alterações`;
    }
    });
}

// Cadastro de Clientes
if (clienteForm) {
    clienteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const nomeInput = document.getElementById('nomeCliente');
    const nome = nomeInput.value;
    const doc = docInput.value;
    const tel = document.getElementById('telCliente').value;

    const isEdit = !!editandoClienteId;
    if (doc && !validarDocumento(doc)) {
        alert("CPF ou CNPJ inválido. Por favor, verifique os números.");
        docInput.classList.add('error-input');
        return;
    }
    docInput.classList.remove('error-input');

    if (editandoClienteId) {
        const clienteRef = doc(db, "clientes", editandoClienteId);
        btnSalvarCliente.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ATUALIZANDO...`;
        await updateDoc(clienteRef, { nome, doc, tel });
        editandoClienteId = null;
        btnSalvarCliente.innerHTML = `<i class="fas fa-user-plus"></i> Cadastrar Cliente`;
        btnCancelarEdicaoCliente.style.display = "none";
    } else {
        await addDoc(collection(db, "clientes"), { 
            userId: auth.currentUser.uid,
            nome, doc, tel 
        });
    }
    window.showToast(isEdit ? "DADOS DO CLIENTE ATUALIZADOS" : "CLIENTE CADASTRADO COM SUCESSO");
    clienteForm.reset();
    });
}

// Navegação
window.showSection = (sectionId) => {
    // Esconde todas as seções
    document.querySelectorAll('main section').forEach(section => {
        section.style.display = 'none';
    });
    // Mostra a seção desejada
    document.getElementById(sectionId).style.display = 'block';

    // Atualiza o estado visual dos botões do menu
    document.querySelectorAll('.sidebar-nav button').forEach(btn => {
        const isMatch = btn.getAttribute('onclick')?.includes(`'${sectionId}'`);
        btn.classList.toggle('active', !!isMatch);
    });
    
    // Fecha o menu automaticamente no mobile após selecionar uma seção
    if (window.innerWidth <= 1000) {
        document.querySelector('.sidebar').classList.remove('mobile-active');
        document.querySelector('.sidebar-overlay').classList.remove('active');
    }

    if(sectionId === 'financeiro' || sectionId === 'dashboard') {
        window.atualizarFinanceiro();
    } else if (sectionId === 'clientes') {
        window.renderizarClientes(); 
    } else if (sectionId === 'fretes') {
        window.renderizarFretes(); 
    } else if (sectionId === 'gestao-contas') {
        window.renderizarGestaoContas();
    }
};

window.renderizarGestaoContas = () => {
    const listaBody = document.getElementById('listaGestaoContas');
    const searchInput = document.getElementById('searchContas');
    const filterFluxo = document.getElementById('filterFluxo').value;
    const resumoPendencias = document.getElementById('resumoPendencias');
    
    if (!listaBody) return;
    listaBody.innerHTML = '';

    const searchTerm = searchInput.value.toLowerCase();
    const hoje = new Date().toISOString().split('T')[0];

    const filtrados = fretes.filter(f => {
        const matchesSearch = f.cliente.toLowerCase().includes(searchTerm) || f.rota.toLowerCase().includes(searchTerm);
        const isAtrasado = f.dataVencimento && f.dataVencimento < hoje && (!f.cobradoCliente || !f.pagoTerceiro);
        
        let matchesFluxo = true;
        if (filterFluxo === "receber") matchesFluxo = !f.cobradoCliente;
        else if (filterFluxo === "pagar") matchesFluxo = !f.pagoTerceiro;
        else if (filterFluxo === "atrasados") matchesFluxo = isAtrasado;

        return matchesSearch && matchesFluxo;
    });

    let totalPendenteReceber = 0;
    let totalPendentePagar = 0;

    filtrados.forEach(f => {
        const custoTotal = f.custos ? calcularTotalCustos(f.custos) : (f.custo || 0);
        if (!f.cobradoCliente) totalPendenteReceber += f.valor;
        if (!f.pagoTerceiro) totalPendentePagar += custoTotal;

        const vencimentoFormatado = f.dataVencimento ? f.dataVencimento.split('-').reverse().join('/') : '-';
        const isOverdue = f.dataVencimento && f.dataVencimento < hoje && (!f.cobradoCliente || !f.pagoTerceiro);

        // Gera a lista de custos individuais com ícones clicáveis para a gestão de contas
        const custosHtml = f.custos && f.custos.length > 0 ? f.custos.map((c, idx) => {
            const iconClass = c.pago ? 'fa-check-circle' : 'fa-circle';
            const iconColor = c.pago ? '#44ff44' : 'var(--silver-medium)';
            const desc = c.descricao === 'Outros' ? `Outros (${c.detalhe || 'N/A'})` : (c.transportadora ? `${c.descricao} (${c.transportadora})` : c.descricao);
            return `<div style="margin-bottom:5px; white-space: nowrap;"><i class="fas ${iconClass} cost-item-pago" style="color:${iconColor}" onclick="window.toggleCustoIndividual('${f.id}', ${idx})"></i> ${desc}</div>`;
        }).join('') : '<span class="status-badge status-pago">Próprio</span>';

        listaBody.innerHTML += `
            <tr>
                <td>
                    <strong>${f.cliente}</strong><br>
                    <small style="opacity:0.6">${f.rota}</small>
                </td>
                <td class="${isOverdue ? 'overdue-alert' : ''}">${vencimentoFormatado}</td>
                <td>R$ ${f.valor.toFixed(2)}</td>
                <td>R$ ${custoTotal.toFixed(2)}</td>
                <td>
                    <span class="status-badge ${f.cobradoCliente ? 'status-pago' : 'status-pendente'}">
                        ${f.cobradoCliente ? 'Recebido' : 'Pendente'}
                    </span>
                </td>
                <td>${custosHtml}</td>
                <td>
                    <div class="gestao-btn-group">
                        <button onclick="toggleFinanc('${f.id}', 'cobradoCliente')" class="btn-edit" title="Dar baixa Recebimento">
                            <i class="fas ${f.cobradoCliente ? 'fa-times-circle' : 'fa-check-double'}"></i>
                        </button>
                        <button onclick="toggleFinanc('${f.id}', 'pagoTerceiro')" class="btn-edit" title="Dar baixa Pagamento 3º">
                            <i class="fas ${f.pagoTerceiro ? 'fa-times-circle' : 'fa-hand-holding-usd'}"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    if (resumoPendencias) {
        resumoPendencias.innerHTML = `PENDÊNCIAS FILTRADAS | A RECEBER: R$ ${totalPendenteReceber.toFixed(2)} | A PAGAR: R$ ${totalPendentePagar.toFixed(2)}`;
    }
};

window.mudarPaginaExtrato = (direcao) => {
    extratoPaginaAtual += direcao;
    const registrosPorPaginaExtrato = 5;
    const totalPaginas = Math.ceil(fretes.length / registrosPorPaginaExtrato) || 1;
    if (extratoPaginaAtual < 1) extratoPaginaAtual = 1;
    if (extratoPaginaAtual > totalPaginas) extratoPaginaAtual = totalPaginas;
    atualizarFinanceiro();
};

function atualizarGrafico() {
    const chartElement = document.getElementById('barChart');
    if (!chartElement) return;

    const mesesNomes = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    const hoje = new Date();
    const ultimos6Meses = [];

    // Prepara os últimos 6 meses
    for (let i = 5; i >= 0; i--) {
        const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
        ultimos6Meses.push({
            mes: d.getMonth(),
            ano: d.getFullYear(),
            nome: mesesNomes[d.getMonth()],
            lucro: 0
        });
    }

    // Soma o lucro de cada frete no mês correspondente
    fretes.forEach(f => {
        const [dia, mes, ano] = f.data.split('/').map(Number);
        const dataFrete = new Date(ano, mes - 1, dia);
        
        const bucket = ultimos6Meses.find(m => m.mes === dataFrete.getMonth() && m.ano === dataFrete.getFullYear());
        if (bucket) {
            const custoTotal = f.custos ? calcularTotalCustos(f.custos) : (f.custo || 0);
            bucket.lucro += (f.valor - custoTotal);
        }
    });

    const maxLucro = Math.max(...ultimos6Meses.map(m => m.lucro), 1); // Evita divisão por zero

    chartElement.innerHTML = ultimos6Meses.map(m => {
        // Limitamos a altura máxima da barra em 80% para garantir espaço para o texto acima
        const altura = Math.max((m.lucro / maxLucro) * 80, 2); 
        return `
            <div class="bar-item">
                <span class="bar-value">R$ ${m.lucro.toFixed(2)}</span>
                <div class="bar" style="height: ${altura}%" title="R$ ${m.lucro.toFixed(2)}"></div>
                <span class="bar-label">${m.nome}</span>
            </div>
        `;
    }).join('');
}

window.atualizarFinanceiro = () => {
    const extratoBody = document.getElementById('extratoFinanceiro');
    const searchInput = document.getElementById('searchFinanceiro');
    const filterTipo = document.getElementById('filterTipoFinanc');
    const filterMes = document.getElementById('filterMesFinanc');
    if (!extratoBody || !filterTipo) return;
    
    extratoBody.innerHTML = '';
    
    const searchTerm = searchInput ? searchInput.value.toLowerCase() : "";
    const tipo = filterTipo.value;
    const mesAtual = new Date().getMonth();
    const anoAtual = new Date().getFullYear();

    // Filtragem para a Lista de Gestão
    const fretesFiltrados = fretes.filter(f => {
        const matchesSearch = f.cliente.toLowerCase().includes(searchTerm) || f.rota.toLowerCase().includes(searchTerm);
        const matchesTipo = tipo === "todos" || 
                           (tipo === "pendente_receber" && !f.cobradoCliente) || 
                           (tipo === "pendente_pagar" && !f.pagoTerceiro);
        
        let matchesMes = true;
        if (filterMes?.value === "atual") {
            const [d, m, a] = f.data.split('/').map(Number);
            matchesMes = (m - 1 === mesAtual && a === anoAtual);
        }
        return matchesSearch && matchesTipo && matchesMes;
    });

    const registrosPorPaginaExtrato = 5;
    const totalPaginas = Math.ceil(fretesFiltrados.length / registrosPorPaginaExtrato) || 1;

    const totais = fretes.reduce((acc, f) => {
        const custoTotal = f.custos ? calcularTotalCustos(f.custos) : (f.custo || 0);
        const lucro = f.valor - custoTotal;
        acc.receita += f.valor;
        acc.custo += custoTotal;
        acc.lucro += lucro;
        if (!f.cobradoCliente) acc.aReceber += f.valor;
        if (!f.pagoTerceiro) acc.aPagar += custoTotal;

        return acc;
    }, { receita: 0, custo: 0, lucro: 0, aReceber: 0, aPagar: 0 });

    // Paginação do Extrato
    const inicio = (extratoPaginaAtual - 1) * registrosPorPaginaExtrato;
    if (extratoPaginaAtual > totalPaginas) extratoPaginaAtual = totalPaginas;
    const fretesPaginados = fretesFiltrados.slice(inicio, inicio + registrosPorPaginaExtrato);
    
    const formatarMoeda = (valor) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    fretesPaginados.forEach(f => {
        const custoTotal = f.custos ? calcularTotalCustos(f.custos) : (f.custo || 0);
        const lucro = f.valor - custoTotal;
        const margemLucro = f.valor > 0 ? (lucro / f.valor) * 100 : 0;
        const corMargem = margemLucro >= 0 ? '#44ff44' : '#ff4444';
        
        const iconPago = f.pagoTerceiro ? 'fa-check-circle' : 'fa-circle';
        const iconCobrado = f.cobradoCliente ? 'fa-check-circle' : 'fa-circle';
        const colorPago = f.pagoTerceiro ? '#44ff44' : 'var(--silver-medium)';
        const colorCobrado = f.cobradoCliente ? '#44ff44' : 'var(--silver-medium)';

        extratoBody.innerHTML += `
            <tr>
                <td>${f.data}</td>
                <td><strong>${f.cliente}</strong><br><small>${f.rota}</small></td>
                <td class="priority-low" style="color: var(--white)">R$ ${f.valor.toFixed(2)}</td>
                <td class="priority-low" style="color: var(--silver-light)">R$ ${custoTotal.toFixed(2)}</td>
                <td class="priority-low" style="color: ${corMargem}; font-family: 'JetBrains Mono', monospace;">${margemLucro.toFixed(2)}%</td>
                <td style="font-weight: bold">R$ ${lucro.toFixed(2)}</td>
                <td>
                    <div class="financeiro-td">
                        <i class="fas ${iconPago}" style="color: ${colorPago}" title="Pagar Terceiro" onclick="toggleFinanc('${f.id}', 'pagoTerceiro')"></i>
                        <i class="fas ${iconCobrado}" style="color: ${colorCobrado}" title="Receber Cliente" onclick="toggleFinanc('${f.id}', 'cobradoCliente')"></i>
                    </div>
                </td>
            </tr>
        `;
    });

    const infoPagina = document.getElementById('infoPaginaExtrato');
    if (infoPagina) infoPagina.innerText = `PÁGINA ${extratoPaginaAtual} DE ${totalPaginas}`;

    const valReceita = formatarMoeda(totais.receita);
    const valAReceber = formatarMoeda(totais.aReceber);
    const valAPagar = formatarMoeda(totais.aPagar);
    const valLucro = formatarMoeda(totais.lucro);

    // Atualiza os cards no Dashboard com verificação de existência
    const elDashReceita = document.getElementById('dashTotalReceita');
    const elDashAReceber = document.getElementById('dashTotalAReceber');
    const elDashAPagar = document.getElementById('dashTotalAPagar');
    const elDashLucro = document.getElementById('dashLucroLiquido');

    if (elDashReceita) elDashReceita.innerText = valReceita;
    if (elDashAReceber) elDashAReceber.innerText = valAReceber;
    if (elDashAPagar) elDashAPagar.innerText = valAPagar;
    if (elDashLucro) {
        elDashLucro.innerText = valLucro;
        elDashLucro.style.color = totais.lucro >= 0 ? 'var(--text-light)' : 'var(--error-color)';
    }

    const lucroLiquidoCard = document.getElementById('lucroLiquidoCardDash');
    if (lucroLiquidoCard) {
        if (totais.lucro > recordLucro) {
            recordLucro = totais.lucro;
            localStorage.setItem('recordLucro', recordLucro.toFixed(2));
            lucroLiquidoCard.classList.add('record-high');
        } else if (totais.lucro === recordLucro && recordLucro > 0) {
            lucroLiquidoCard.classList.add('record-high');
        } else {
            lucroLiquidoCard.classList.remove('record-high');
        }
    }

    atualizarGrafico();
}

window.renderizarFretes = () => {
    const searchEl = document.getElementById('searchFrete');
    const filterFinancEl = document.getElementById('filterFinanceiro');
    const dateIn = document.getElementById('filterDataInicio');
    const dateOut = document.getElementById('filterDataFim');
    if (!searchEl || !listaFretes || !filterFinancEl) return;

    const searchTerm = searchEl.value.toLowerCase();
    const valIn = dateIn.value; // YYYY-MM-DD
    const valOut = dateOut.value;

    // Coleta os status selecionados nos botões (chips)
    const activeChips = document.querySelectorAll('.status-chip.active');
    const selectedStatuses = Array.from(activeChips).map(c => c.dataset.status);
    const filterFinanc = filterFinancEl.value;
    
    listaFretes.innerHTML = '';

    const fretesFiltrados = fretes.filter(f => {
        const matchesSearch = f.cliente.toLowerCase().includes(searchTerm) || 
                              f.destinatario.toLowerCase().includes(searchTerm) ||
                              f.rota.toLowerCase().includes(searchTerm);
        const matchesStatus = selectedStatuses.length === 0 || selectedStatuses.includes(f.status);
        const matchesFinanc = filterFinanc === "" || 
                              (filterFinanc === "pendente_receber" && !f.cobradoCliente) ||
                              (filterFinanc === "pendente_pagar" && !f.pagoTerceiro);

        // Lógica de filtro por data
        let matchesDate = true;
        if (f.timestamp) {
            const dataFrete = new Date(f.timestamp).toISOString().split('T')[0];
            if (valIn && dataFrete < valIn) matchesDate = false;
            if (valOut && dataFrete > valOut) matchesDate = false;
        }

        return matchesSearch && matchesStatus && matchesFinanc && matchesDate;
    });

    // Atualiza o resumo do histórico
    const totalValor = fretesFiltrados.reduce((sum, f) => sum + (f.valor || 0), 0);
    const totalLucro = fretesFiltrados.reduce((sum, f) => {
        const custo = f.custos ? f.custos.reduce((s, c) => s + (c.valor || 0), 0) : (f.custo || 0);
        return sum + (f.valor - custo);
    }, 0);

    const resumoEl = document.getElementById('resumoFretesFiltrados');
    if (resumoEl) {
        resumoEl.innerHTML = `
            <div><i class="fas fa-boxes"></i> Fretes: <strong>${fretesFiltrados.length}</strong></div>
            <div><i class="fas fa-hand-holding-usd"></i> Receita: <strong>R$ ${totalValor.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</strong></div>
            <div><i class="fas fa-chart-pie"></i> Lucro Est.: <strong style="color: #44ff44">R$ ${totalLucro.toLocaleString('pt-BR', {minimumFractionDigits: 2})}</strong></div>
        `;
    }
    
    const totalPaginas = Math.ceil(fretesFiltrados.length / freteRegistrosPorPagina) || 1;
    if (fretePaginaAtual > totalPaginas) fretePaginaAtual = totalPaginas;

    const inicio = (fretePaginaAtual - 1) * freteRegistrosPorPagina;
    const fim = inicio + freteRegistrosPorPagina;
    const fretesExibidos = fretesFiltrados.slice(inicio, fim);
    
    const infoPagina = document.getElementById('infoPaginaFrete');
    const btnAnterior = document.getElementById('btnAnteriorFrete');
    const btnProximo = document.getElementById('btnProximoFrete');

    if (infoPagina && btnAnterior && btnProximo) {
        infoPagina.innerText = `PÁGINA ${fretePaginaAtual} DE ${totalPaginas}`;
        btnAnterior.disabled = fretePaginaAtual === 1;
        btnProximo.disabled = fretePaginaAtual === totalPaginas;
    }

    if (fretesExibidos.length === 0) {
        listaFretes.innerHTML = '<tr><td colspan="11" style="text-align: center; padding: 40px; color: var(--silver-medium);">Nenhum frete encontrado.</td></tr>';
        return;
    }

    fretesExibidos.forEach(f => {
        const custoTotal = f.custos ? calcularTotalCustos(f.custos) : (f.custo || 0);
        const lucro = f.valor - custoTotal;
        const lucroColor = lucro >= 0 ? 'var(--white)' : 'var(--silver-light)';
        
        const hoje = new Date().toISOString().split('T')[0];
        const isOverdue = !f.cobradoCliente && f.dataVencimento && f.dataVencimento < hoje;
        const vencimentoFormatado = f.dataVencimento ? f.dataVencimento.split('-').reverse().join('/') : '-';
        const previsaoFormatada = f.previsaoEntrega ? f.previsaoEntrega.split('-').reverse().join('/') : '-';

        const statusOptions = ["Aguardando Coleta", "Objeto Coletado", "Pendente", "Em Trânsito", "Entregue", "Entrega 2", "Entrega 3", "Reentrega 2", "Problema na Entrega", "Avariado", "Extraviado", "Cancelado"];
        const optionsHtml = statusOptions.map(opt => 
            `<option value="${opt}" ${f.status === opt ? 'selected' : ''}>${opt}</option>`
        ).join('');

        const iconPago = f.pagoTerceiro ? 'fa-check-circle' : 'fa-circle';
        const iconCobrado = f.cobradoCliente ? 'fa-check-circle' : 'fa-circle';
        const colorPago = f.pagoTerceiro ? '#44ff44' : 'var(--silver-medium)';
        const colorCobrado = f.cobradoCliente ? '#44ff44' : 'var(--silver-medium)';

        listaFretes.innerHTML += `
            <tr data-row-status="${f.status}">
                <td><span style="color: var(--white); font-weight: 600;">${f.cliente}</span></td>
                <td class="priority-low" style="font-size: 0.85rem;">${f.destinatario || '-'}</td>
                <td class="priority-low">
                    <div style="font-size: 0.85rem; margin-bottom: 4px;">${f.rota}</div>
                    <div style="color: var(--silver-medium); font-size: 0.75rem; display: flex; flex-wrap: wrap; gap: 5px; align-items: center;">
                        ${f.custos && f.custos.length > 0 ? f.custos.map((c, idx) => {
                            const iconClass = c.pago ? 'fa-check-circle' : 'fa-circle';
                            const iconColor = c.pago ? '#44ff44' : 'var(--silver-medium)';
                            const pagoStatus = `<i class="fas ${iconClass} cost-item-pago" style="color:${iconColor}" onclick="window.toggleCustoIndividual('${f.id}', ${idx})"></i> `;
                            
                            if (c.descricao === 'Outros') {
                                return `<span>${pagoStatus}Outros</span>`;
                            } else if (c.transportadora) {
                                return `<span>${pagoStatus}${c.descricao}</span>`;
                            }
                            return `<span>${pagoStatus}${c.descricao}</span>`;
                        }).join(' | ') : 'Próprio'}
                    </div>
                </td>
                <td class="priority-low" style="font-family: 'JetBrains Mono', monospace; font-size: 0.8rem;">${f.cte || '-'}</td>
                <td class="priority-low ${isOverdue ? 'overdue-alert' : ''}">${vencimentoFormatado} ${isOverdue ? '⚠️' : ''}</td>
                <td class="priority-low">${previsaoFormatada}</td>
                <td style="font-family: 'JetBrains Mono', monospace; font-weight: 700;">R$ ${f.valor.toFixed(2)}</td>
                <td class="priority-low" style="color: ${lucroColor}; font-family: 'JetBrains Mono', monospace;">R$ ${lucro.toFixed(2)}</td>
                <td class="financeiro-td priority-low">
                    <i class="fas ${iconPago}" style="color: ${colorPago}" title="Pago ao Terceiro" onclick="toggleFinanc('${f.id}', 'pagoTerceiro')"></i>
                    <i class="fas ${iconCobrado}" style="color: ${colorCobrado}" title="Recebido do Cliente" onclick="toggleFinanc('${f.id}', 'cobradoCliente')"></i>
                </td>
                <td>
                    <select onchange="atualizarStatusFrete('${f.id}', this.value)" class="status-select" data-status="${f.status}">
                        ${optionsHtml}
                    </select>
                </td>
                <td style="white-space: nowrap;">
                    <div class="gestao-btn-group">
                        <button onclick="window.abrirDetalhesFrete('${f.id}')" class="btn-edit" title="Ficha Completa"><i class="fas fa-eye"></i></button>
                        <button onclick="abrirTimeline('${f.id}')" class="btn-edit" title="Rastreio"><i class="fas fa-history"></i></button>
                        <button onclick="window.copiarLinkRastreio('${f.id}')" class="btn-edit" title="Link Cliente"><i class="fas fa-link"></i></button>
                        <button onclick="editarFrete('${f.id}')" class="btn-edit" title="Editar"><i class="fas fa-edit"></i></button>
                        ${isOverdue ? `
                            <button onclick="window.enviarCobrancaWhatsApp('${f.id}')" class="btn-edit" title="WhatsApp" style="color: #25D366;"><i class="fab fa-whatsapp"></i></button>
                        ` : ''}
                        <button onclick="window.removerFrete('${f.id}', this)" class="btn-delete" title="Excluir"><i class="fas fa-trash-alt"></i></button>
                    </div>
                </td>
            </tr>
        `;
    });
};

window.exportarParaCSV = () => {
    if (fretes.length === 0) return;
    
    const headers = ["Data", "Cliente", "Destinatario", "Rota", "Valor", "Status", "CTe"];
    const rows = fretes.map(f => [
        f.data,
        f.cliente,
        f.destinatario,
        f.rota,
        f.valor.toFixed(2).replace('.', ','),
        f.status,
        f.cte || ""
    ]);

    let csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].map(e => e.join(";")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `historico_revex_${new Date().getTime()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

window.mudarPaginaFrete = (direcao) => {
    fretePaginaAtual += direcao;
    renderizarFretes();
};

window.copiarLinkRastreio = (id) => {
    const frete = fretes.find(f => f.id === id);
    const codigo = frete?.codigoRastreio || id; // Usa o código curto se existir, senão o ID
    const url = `${window.location.origin}${window.location.pathname.replace('index.html', '')}rastreio.html?id=${codigo}`;
    navigator.clipboard.writeText(url).then(() => {
        window.showToast("LINK DE RASTREIO COPIADO!");
    });
};

window.copiarCodigoRastreio = (id) => {
    const frete = fretes.find(f => f.id === id);
    const codigo = frete?.codigoRastreio || id; // Usa o código curto se existir, senão o ID
    navigator.clipboard.writeText(codigo).then(() => {
        window.showToast("CÓDIGO DE RASTREIO COPIADO!");
    });
};

// --- VISUALIZAÇÃO COMPLETA DO FRETE ---
window.abrirDetalhesFrete = (id) => {
    const f = fretes.find(frete => frete.id === id);
    if (!f) return;

    const container = document.getElementById('detalhesContainer');
    const formatMoeda = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    
    const custosTotal = f.custos ? calcularTotalCustos(f.custos) : (f.custo || 0);

    container.innerHTML = `
        <div class="detalhe-secao">
            <h4>Informações Gerais</h4>
            <div class="info-item"><span class="info-label">Cliente:</span> <span class="info-value">${f.cliente}</span></div>
            <div class="info-item"><span class="info-label">Destinatário:</span> <span class="info-value">${f.destinatario || '-'}</span></div>
            <div class="info-item"><span class="info-label">CTe:</span> <span class="info-value">${f.cte || 'N/A'}</span></div>
            <div class="info-item"><span class="info-label">Status Atual:</span> <span class="info-value">${f.status}</span></div>
        </div>
        <div class="detalhe-secao">
            <h4>Logística e Datas</h4>
            <div class="info-item"><span class="info-label">Rota:</span> <span class="info-value">${f.rota}</span></div>
            <div class="info-item"><span class="info-label">Lançamento:</span> <span class="info-value">${f.data}</span></div>
            <div class="info-item"><span class="info-label">Previsão:</span> <span class="info-value">${f.previsaoEntrega ? f.previsaoEntrega.split('-').reverse().join('/') : '-'}</span></div>
            <div class="info-item"><span class="info-label">Entrega:</span> <span class="info-value">${f.dataEntrega ? f.dataEntrega.split('-').reverse().join('/') : '-'}</span></div>
        </div>
        <div class="detalhe-secao">
            <h4>Financeiro</h4>
            <div class="info-item"><span class="info-label">Valor do Frete:</span> <span class="info-value">${formatMoeda(f.valor)}</span></div>
            <div class="info-item"><span class="info-label">Total Custos:</span> <span class="info-value">${formatMoeda(custosTotal)}</span></div>
            <div class="info-item"><span class="info-label">Lucro Estimado:</span> <span class="info-value" style="color:#44ff44">${formatMoeda(f.valor - custosTotal)}</span></div>
            <div class="info-item"><span class="info-label">Vencimento:</span> <span class="info-value">${f.dataVencimento ? f.dataVencimento.split('-').reverse().join('/') : '-'}</span></div>
        </div>
        <div class="detalhe-secao">
            <h4>Status de Cobrança</h4>
            <div class="info-item"><span class="info-label">Recebido do Cliente:</span> <span class="status-badge ${f.cobradoCliente ? 'status-pago' : 'status-pendente'}">${f.cobradoCliente ? 'Sim' : 'Pendente'}</span></div>
            <div class="info-item"><span class="info-label">Pagamento Terceiros:</span> <span class="status-badge ${f.pagoTerceiro ? 'status-pago' : 'status-pendente'}">${f.pagoTerceiro ? 'Liquidado' : 'Pendente'}</span></div>
        </div>
        <div class="detalhe-secao full">
            <h4>Detalhamento de Itens de Custo</h4>
            ${f.custos && f.custos.length > 0 ? f.custos.map(c => `
                <div class="info-item" style="display:flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.05); padding: 5px 0;">
                    <span>${c.pago ? '✅' : '❌'} <strong>${c.descricao}</strong> ${c.transportadora ? `(${c.transportadora})` : ''} ${c.detalhe ? `- ${c.detalhe}` : ''}</span>
                    <span class="info-value">${formatMoeda(c.valor)}</span>
                </div>
            `).join('') : '<p>Nenhum custo extra lançado.</p>'}
        </div>
        <div class="detalhe-secao full">
            <h4>Observações Iniciais</h4>
            <p class="info-value" style="font-weight: 400; font-style: italic; opacity: 0.8;">
                ${f.historico && f.historico.length > 0 ? f.historico[0].msg : 'Nenhuma observação registrada.'}
            </p>
        </div>
    `;

    document.getElementById('modalDetalhes').style.display = 'flex';
};

window.fecharModalDetalhes = () => {
    document.getElementById('modalDetalhes').style.display = 'none';
};

// --- GESTÃO DE CUSTOS INDIVIDUAIS ---
window.toggleCustoIndividual = async (id, index) => {
    const frete = fretes.find(f => f.id === id);
    if (!frete || !frete.custos) return;

    // Cria uma cópia profunda dos custos para modificar
    const novosCustos = JSON.parse(JSON.stringify(frete.custos));
    novosCustos[index].pago = !novosCustos[index].pago;

    // Se todos os custos individuais estiverem pagos, marca o status global como pago
    const todosPagos = novosCustos.every(c => c.pago);

    try {
        const freteRef = doc(db, "fretes", id);
        await updateDoc(freteRef, { 
            custos: novosCustos,
            pagoTerceiro: todosPagos
        });
        window.showToast("STATUS DE CUSTO ATUALIZADO");
    } catch (error) {
        console.error("Erro ao atualizar custo individual:", error);
    }
};

window.toggleFinanc = async (id, campo) => {
    const frete = fretes.find(f => f.id === id);
    if (!frete) return;
    
    const freteRef = doc(db, "fretes", id);
    const novoValor = !frete[campo];
    
    let updateData = { [campo]: novoValor };

    // Se estiver alterando o status global de pagamento, sincroniza os itens individuais
    if (campo === 'pagoTerceiro' && frete.custos) {
        updateData.custos = frete.custos.map(c => ({ ...c, pago: novoValor }));
    }

    await updateDoc(freteRef, updateData);
};

window.renderizarClientes = () => {
    const searchTerm = document.getElementById('searchCliente')?.value.toLowerCase() || "";
    listaClientes.innerHTML = '';

    const clientesFiltrados = clientes.filter(c => 
        c.nome.toLowerCase().includes(searchTerm) || 
        c.doc.toLowerCase().includes(searchTerm)
    );

    clientesFiltrados.forEach(c => {
        listaClientes.innerHTML += `
            <tr>
                <td>${c.nome}</td>
                <td class="priority-low">${c.doc}</td>
                <td class="priority-low">${c.tel}</td>
                <td>
                    <button onclick="editarCliente('${c.id}')" class="btn-edit" title="Editar"><i class="fas fa-edit"></i></button>
                    <button onclick="window.removerCliente('${c.id}', this)" class="btn-delete" title="Excluir"><i class="fas fa-trash-alt"></i></button>
                </td>
            </tr>
        `;
    });
};

window.editarFrete = (id) => {
    const frete = fretes.find(f => f.id === id);
    if (frete) {
        editandoId = id;
        clienteSelect.value = frete.cliente === "Não informado" ? "" : frete.cliente;
        document.getElementById('destinatario').value = frete.destinatario || "";
        document.getElementById('origem').value = frete.origem || frete.rota.split(' -> ')[0];
        document.getElementById('destino').value = frete.destino || frete.rota.split(' -> ')[1];
        document.getElementById('valor').value = frete.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        
        // Limpa e repopula os custos
        const container = document.getElementById('containerCustos');
        container.innerHTML = '';
        if (frete.custos) {
            frete.custos.forEach(c => window.adicionarLinhaCusto(c.descricao, c.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), c.detalhe, c.transportadora, c.pago));
        } else if (frete.custo) {
            window.adicionarLinhaCusto(frete.terceirizado || 'Custo Base', frete.custo);
        }

        document.getElementById('dataVencimento').value = frete.dataVencimento || "";
        document.getElementById('previsaoEntrega').value = frete.previsaoEntrega || "";
        document.getElementById('dataEntrega').value = frete.dataEntrega || "";
        document.getElementById('cte').value = frete.cte || "";
        document.getElementById('status').value = frete.status;
        document.getElementById('pagoTerceiro').checked = !!frete.pagoTerceiro;
        document.getElementById('cobradoCliente').checked = !!frete.cobradoCliente;
        
        btnSalvarFrete.innerHTML = `<i class="fas fa-save"></i> Salvar Alterações`;
        btnCancelarEdicao.style.display = "inline-block";
        showSection('fretes'); // Garante que o usuário veja o formulário
    }
};

window.cancelarEdicao = () => {
    editandoId = null;
    freteForm.reset();
    btnSalvarFrete.innerHTML = `<i class="fas fa-plus-circle"></i> Cadastrar Frete`;
    btnCancelarEdicao.style.display = "none";
};

window.editarCliente = (id) => {
    const cliente = clientes.find(c => c.id === id);
    if (cliente) {
        editandoClienteId = id;
        document.getElementById('nomeCliente').value = cliente.nome;
        document.getElementById('docCliente').value = cliente.doc || "";
        document.getElementById('telCliente').value = cliente.tel || "";
        
        btnSalvarCliente.innerHTML = `<i class="fas fa-save"></i> Salvar Alterações`;
        btnCancelarEdicaoCliente.style.display = "inline-block";
    }
};

window.cancelarEdicaoCliente = () => {
    editandoClienteId = null;
    clienteForm.reset();
    btnSalvarCliente.innerHTML = `<i class="fas fa-user-plus"></i> Cadastrar Cliente`;
    btnCancelarEdicaoCliente.style.display = "none";
};

window.imprimirComprovante = (id) => {
    const f = fretes.find(frete => frete.id === id);
    const janelaPrint = window.open('', '', 'width=800,height=600');

    const terceirizados = f.custos && f.custos.length > 0 
        ? f.custos.map(c => c.transportadora || c.descricao).join(', ') 
        : 'Frota Própria';
    
    janelaPrint.document.write(`
        <html>
        <head>
            <title>Comprovante de Frete - TransLog</title>
            <style>
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap');
                body { font-family: sans-serif; padding: 40px; color: #000; }
                .header { border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 20px; }
                .detalhes { line-height: 1.6; }
                .campo { font-weight: bold; text-transform: uppercase; font-size: 12px; }
            </style>
        </head>
        <body>
            <div class="header"><h1>TRANSLOG - ORDEM DE SERVIÇO</h1></div>
            <div class="detalhes">
                <p><span class="campo">Data:</span> ${f.data}</p>
                <p><span class="campo">Cliente:</span> ${f.cliente}</p>
                <p><span class="campo">Destinatário:</span> ${f.destinatario}</p>
                <p><span class="campo">Rota:</span> ${f.rota}</p>
                <p><span class="campo">CTe:</span> ${f.cte || 'N/A'}</p>
                <p><span class="campo">Previsão Entrega:</span> ${f.previsaoEntrega ? f.previsaoEntrega.split('-').reverse().join('/') : 'N/A'}</p>
                <p><span class="campo">Data Entrega:</span> ${f.dataEntrega ? f.dataEntrega.split('-').reverse().join('/') : 'N/A'}</p>
                <p><span class="campo">Terceirizado:</span> ${terceirizados}</p>
                <p><span class="campo">Status:</span> ${f.status}</p>
                <br><br><br>
                <div style="border-top: 1px solid #000; width: 300px; text-align: center;">Assinatura do Recebedor</div>
            </div>
        </body>
        </html>
    `);
    janelaPrint.document.close();
    janelaPrint.print();
};

window.enviarCobrancaWhatsApp = (id) => {
    const f = fretes.find(frete => frete.id === id);
    const clienteObj = clientes.find(c => c.nome === f.cliente);
    
    if (!clienteObj || !clienteObj.tel) {
        alert("Erro: Telefone do cliente não cadastrado.");
        return;
    }

    const telLimpo = clienteObj.tel.replace(/\D/g, '');
    const vencimento = f.dataVencimento.split('-').reverse().join('/');
    const mensagem = encodeURIComponent(
        `*AVISO DE COBRANÇA - REVEX CONTROL*\n\n` +
        `Olá, *${f.cliente}*.\n` +
        `Identificamos em nosso sistema que o frete referente à rota *${f.rota}* (CTe: ${f.cte || 'N/A'}), com vencimento em *${vencimento}*, ainda não consta como recebido.\n\n` +
        `*Valor:* R$ ${f.valor.toFixed(2)}\n\n` +
        `Poderia verificar o status deste pagamento, por favor? Se já foi efetuado, favor desconsiderar.`
    );

    window.open(`https://wa.me/55${telLimpo}?text=${mensagem}`, '_blank');
};

window.imprimirAvisoCobranca = (id) => {
    const f = fretes.find(frete => frete.id === id);
    const vencimento = f.dataVencimento.split('-').reverse().join('/');
    const janelaPrint = window.open('', '', 'width=800,height=600');
    
    janelaPrint.document.write(`
        <html>
        <head>
            <title>Aviso de Cobrança - ${f.cliente}</title>
            <style>
                body { font-family: 'Inter', sans-serif; padding: 50px; line-height: 1.6; color: #333; }
                .header { text-align: center; border-bottom: 2px solid #000; margin-bottom: 30px; }
                .content { margin-bottom: 40px; }
                .box { border: 1px solid #ddd; padding: 20px; background: #f9f9f9; }
                .footer { font-size: 12px; text-align: center; margin-top: 50px; color: #777; }
            </style>
        </head>
        <body>
            <div class="header"><h1>NOTIFICAÇÃO DE DÉBITO</h1></div>
            <div class="content">
                <p>Prezados, <strong>${f.cliente}</strong></p>
                <p>Informamos que, até a presente data, não acusamos o recebimento do pagamento referente ao serviço de transporte abaixo detalhado:</p>
                <div class="box">
                    <p><strong>Serviço:</strong> Transporte de Carga (${f.rota})</p>
                    <p><strong>Documento/CTe:</strong> ${f.cte || 'N/A'}</p>
                    <p><strong>Vencimento:</strong> ${vencimento}</p>
                    <p><strong>VALOR TOTAL: R$ ${f.valor.toFixed(2)}</strong></p>
                </div>
            </div>
            <div class="footer">Gerado automaticamente por Revex Control em ${new Date().toLocaleDateString()}</div>
        </body>
        </html>
    `);
    janelaPrint.document.close();
    janelaPrint.print();
};

window.atualizarStatusFrete = async (id, novoStatus) => {
    const frete = fretes.find(f => f.id === id);
    if (!frete) return;

    // Solicita a observação personalizada ao usuário
    const observacao = prompt(`Deseja adicionar uma observação para o status "${novoStatus}"?`, "");

    // Se o usuário clicar em "Cancelar", abortamos a atualização e resetamos a interface
    if (observacao === null) {
        renderizarFretes();
        return;
    }

    const textNote = observacao.trim();
    const freteRef = doc(db, "fretes", id);
    const novoEvento = {
        status: novoStatus,
        data: new Date().toLocaleString('pt-BR'), // Grava data e hora
        msg: textNote !== "" ? textNote : `Status alterado para ${novoStatus}`,
        isCustom: textNote !== ""
    };

    const historicoAtualizado = [...(frete.historico || []), novoEvento];
    await updateDoc(freteRef, { status: novoStatus, historico: historicoAtualizado });
    window.showToast(`STATUS ATUALIZADO: ${novoStatus.toUpperCase()}`);
};

window.abrirTimeline = (id) => {
    const frete = fretes.find(f => f.id === id);
    const container = document.getElementById('timelineContainer');
    const modal = document.getElementById('modalTimeline');

    const icons = {
        "Aguardando Coleta": "fa-clock",
        "Objeto Coletado": "fa-box",
        "Pendente": "fa-pause-circle",
        "Em Trânsito": "fa-truck-fast",
        "Entregue": "fa-check-double",
        "Problema na Entrega": "fa-exclamation-triangle",
        "Avariado": "fa-heart-crack",
        "Extraviado": "fa-map-location-dot",
        "Cancelado": "fa-ban",
        "Feedback do Cliente": "fa-comment-dots"
    };

    container.innerHTML = (frete.historico || []).slice().reverse().map(evento => `
        <div class="timeline-item">
            <div class="timeline-line"></div>
            <div class="timeline-icon">
                <i class="fas ${icons[evento.status] || 'fa-circle'}"></i>
            </div>
            <div class="timeline-content">
                <div class="timeline-date">${evento.data}</div>
                <div class="timeline-status">${evento.status}</div>
                <div class="timeline-msg ${evento.isCustom ? 'is-custom' : ''}">${evento.msg}</div>
            </div>
        </div>
    `).join('');

    modal.style.display = 'flex';
};

window.fecharModalTimeline = () => {
    document.getElementById('modalTimeline').style.display = 'none';
};

function preencherSelectClientes() {
    clienteSelect.innerHTML = '<option value="">Selecione um Cliente</option>';
    clientes.forEach(c => {
        const info = c.doc ? `${c.nome} | ${c.doc}` : c.nome;
        clienteSelect.innerHTML += `<option value="${c.nome}">${info}</option>`;
    });
}

window.removerFrete = async (id, btn) => {
    if (confirm("Deseja apagar este registro da nuvem?")) {
        const row = btn.closest('tr');
        if (row) row.classList.add('removing-row');

        // Aguarda a animação de 500ms terminar antes de deletar no Firebase
        setTimeout(async () => {
            try {
                await deleteDoc(doc(db, "fretes", id));
                window.showToast("REGISTRO EXCLUÍDO COM SUCESSO");
            } catch (error) {
                console.error("Erro ao remover:", error);
                if (row) row.classList.remove('removing-row');
                alert("Erro ao excluir o registro.");
            }
        }, 500);
    }
};

window.removerCliente = async (id, btn) => {
    if (confirm("Deseja apagar este cliente da nuvem?")) {
        const row = btn.closest('tr');
        if (row) row.classList.add('removing-row');

        // Aguarda a animação de 500ms terminar antes de deletar no Firebase
        setTimeout(async () => {
            try {
                await deleteDoc(doc(db, "clientes", id));
                window.showToast("CLIENTE REMOVIDO COM SUCESSO");
            } catch (error) {
                console.error("Erro ao remover cliente:", error);
                if (row) row.classList.remove('removing-row');
                alert("Erro ao excluir o cliente.");
            }
        }, 500);
    }
};

function validarDocumento(valor) {
    const doc = valor.replace(/[^\d]+/g, '');
    if (doc.length === 11) return validarCPF(doc);
    if (doc.length === 14) return validarCNPJ(doc);
    return false;
}

function validarCPF(cpf) {
    if (/^(\d)\1+$/.test(cpf)) return false;
    let soma = 0, resto;
    for (let i = 1; i <= 9; i++) soma = soma + parseInt(cpf.substring(i - 1, i)) * (11 - i);
    resto = (soma * 10) % 11;
    if ((resto == 10) || (resto == 11)) resto = 0;
    if (resto != parseInt(cpf.substring(9, 10))) return false;
    soma = 0;
    for (let i = 1; i <= 10; i++) soma = soma + parseInt(cpf.substring(i - 1, i)) * (12 - i);
    resto = (soma * 10) % 11;
    if ((resto == 10) || (resto == 11)) resto = 0;
    if (resto != parseInt(cpf.substring(10, 11))) return false;
    return true;
}

function validarCNPJ(cnpj) {
    if (/^(\d)\1+$/.test(cnpj)) return false;
    let tamanho = cnpj.length - 2;
    let numeros = cnpj.substring(0, tamanho);
    let digitos = cnpj.substring(tamanho);
    let soma = 0;
    let pos = tamanho - 7;
    for (let i = tamanho; i >= 1; i--) {
        soma += numeros.charAt(tamanho - i) * pos--;
        if (pos < 2) pos = 9;
    }
    let resultado = soma % 11 < 2 ? 0 : 11 - soma % 11;
    if (resultado != digitos.charAt(0)) return false;
    tamanho = tamanho + 1;
    numeros = cnpj.substring(0, tamanho);
    soma = 0;
    pos = tamanho - 7;
    for (let i = tamanho; i >= 1; i--) {
        soma += numeros.charAt(tamanho - i) * pos--;
        if (pos < 2) pos = 9;
    }
    resultado = soma % 11 < 2 ? 0 : 11 - soma % 11;
    if (resultado != digitos.charAt(1)) return false;
    return true;
}

// Função para fazer backup dos dados do localStorage
window.fazerBackup = () => {
    const dadosBackup = {
        fretes: fretes,
        clientes: clientes
    };

    const dadosJson = JSON.stringify(dadosBackup, null, 2); // Formata o JSON com indentação
    const blob = new Blob([dadosJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    const dataAtual = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
    a.download = `backup_translog_${dataAtual}.json`;
    document.body.appendChild(a); // Necessário para Firefox
    a.click();
    document.body.removeChild(a); // Limpa o elemento temporário
    URL.revokeObjectURL(url); // Libera a URL do objeto
    alert("Backup dos dados realizado com sucesso!");
};

// Função para ler o arquivo de backup e restaurar o sistema
importarFileInput.addEventListener('change', (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;

    const leitor = new FileReader();
    leitor.onload = (event) => {
        try {
            const dadosImportados = JSON.parse(event.target.result);
            
            // Validação básica de integridade
            if (dadosImportados.fretes && dadosImportados.clientes) {
                if (confirm("Isso irá substituir todos os dados atuais. Deseja continuar?")) {
                    fretes = dadosImportados.fretes;
                    clientes = dadosImportados.clientes;
                    
                    // Salva e recarrega a interface
                    salvarEDesenhar();
                    salvarClientes();
                    alert("Dados restaurados com sucesso!");
                    location.reload(); // Recarrega para garantir consistência
                }
            } else {
                alert("Arquivo de backup inválido.");
            }
        } catch (erro) {
            alert("Erro ao ler o arquivo: " + erro.message);
        }
    };
    leitor.readAsText(arquivo);
});

// Função para aplicar a máscara de CPF/CNPJ
function applyDocMask(value) {
    let cleanedValue = value.replace(/\D/g, ''); // Remove tudo que não é dígito
    let maskedValue = '';

    if (cleanedValue.length <= 11) { // CPF
        maskedValue = cleanedValue.replace(/(\d{3})(\d)/, '$1.$2');
        maskedValue = maskedValue.replace(/(\d{3})(\d)/, '$1.$2');
        maskedValue = maskedValue.replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    } else { // CNPJ
        maskedValue = cleanedValue.replace(/^(\d{2})(\d)/, '$1.$2');
        maskedValue = maskedValue.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3');
        maskedValue = maskedValue.replace(/\.(\d{3})(\d)/, '.$1/$2');
        maskedValue = maskedValue.replace(/(\d{4})(\d)/, '$1-$2');
        maskedValue = maskedValue.replace(/(-\d{2})\d+?$/, '$1'); // Limita a 18 caracteres (XX.XXX.XXX/XXXX-XX)
    }
    return maskedValue;
}

// Event Listener para aplicar a máscara enquanto o usuário digita
docInput.addEventListener('input', (e) => {
    const cursorPosition = docInput.selectionStart;
    const oldValue = docInput.value;
    const newValue = applyDocMask(e.target.value);
    
    docInput.value = newValue;

    // Tenta manter a posição do cursor
    let newCursorPosition = cursorPosition + (newValue.length - oldValue.length);
    if (newCursorPosition < 0) newCursorPosition = 0;
    if (newCursorPosition > newValue.length) newCursorPosition = newValue.length;
    
    // Ajusta o cursor se ele cair em um caractere de máscara recém-adicionado
    if (oldValue.length < newValue.length) {
        const addedChars = newValue.substring(cursorPosition, newCursorPosition);
        if (addedChars.includes('.') || addedChars.includes('/') || addedChars.includes('-')) {
            newCursorPosition++;
        }
    } else if (oldValue.length > newValue.length) {
        const removedChars = oldValue.substring(newCursorPosition, cursorPosition);
        if (removedChars.includes('.') || removedChars.includes('/') || removedChars.includes('-')) {
            newCursorPosition--;
        }
    }

    docInput.setSelectionRange(newCursorPosition, newCursorPosition);
});


// Função de Inicialização Segura
function inicializarSistema() {
    renderizarFretes();
    renderizarClientes();
    preencherSelectClientes();

    // Inicializar Tema salvo
    const savedTheme = localStorage.getItem('revex_theme');
    if (savedTheme === 'light') {
        document.body.classList.add('light-mode');
        const icon = document.querySelector('#themeToggle i');
        if (icon) icon.className = 'fas fa-moon';
    }

    // Inicializar estado da Sidebar
    const isCollapsed = localStorage.getItem('revex_sidebar_collapsed') === 'true';
    if (isCollapsed && window.innerWidth > 1000) {
        document.querySelector('.sidebar').classList.add('collapsed');
    }

    // Máscara inicial para o campo valor
    const savedEmail = localStorage.getItem('revex_saved_email');
    if (savedEmail) {
        const emailInput = document.getElementById('loginEmail');
        const rememberCheck = document.getElementById('rememberMe');
        if (emailInput) emailInput.value = savedEmail;
        if (rememberCheck) rememberCheck.checked = true;
    }

    const valorInput = document.getElementById('valor');
    if (valorInput) valorInput.addEventListener('input', window.handleInputMoeda);

    // Implementação dos gestos de deslizar (swipe) para mobile
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) {
        let touchStartX = 0;

        document.addEventListener('touchstart', (e) => {
            touchStartX = e.changedTouches[0].screenX;
        }, { passive: true });

        document.addEventListener('touchend', (e) => {
            const touchEndX = e.changedTouches[0].screenX;
            const diffX = touchEndX - touchStartX;

            // Gesto de ABRIR: Inicia perto da borda esquerda (< 30px) e desliza para a direita (> 60px)
            if (touchStartX < 30 && diffX > 60 && !sidebar.classList.contains('mobile-active')) {
                window.toggleMenu();
            }
            
            // Gesto de FECHAR: Desliza para a esquerda (< -60px) quando o menu está aberto
            if (diffX < -60 && sidebar.classList.contains('mobile-active')) {
                window.toggleMenu();
            }
        }, { passive: true });
    }

    console.log("Interface Revex Control renderizada com sucesso.");
    
    // Alerta sênior para migração
    if (fretes.length === 0 && !localStorage.getItem('aviso_migracao')) {
        console.log("Dica: Se você já tinha dados em outro endereço, use a função 'Restaurar Backup' no menu Financeiro.");
        localStorage.setItem('aviso_migracao', 'true');
    }
}

// Lógica de Inicialização (Splash Screen)
// Lógica de Inicialização com efeito de carregamento
window.addEventListener('load', () => {
    inicializarSistema();
    const preloader = document.getElementById('preloader');
    if (preloader) {
        setTimeout(() => {
            preloader.classList.add('hidden');
        }, 1200); // Duração do efeito visual para dar tempo de ler a mensagem
    }
});

onAuthStateChanged(auth, (user) => {
    if (user) {
        document.body.classList.remove('auth-mode');
        document.getElementById('login-screen').style.display = 'none';
        document.querySelector('.sidebar').style.display = 'flex';
        document.querySelector('.content').style.display = 'block';
        window.showSection('dashboard'); // Agora inicia no Dashboard
        syncCloudData();
    } else {
        // Limpa a sincronização de dados quando o usuário sai
        if (unsubFretes) unsubFretes();
        if (unsubClientes) unsubClientes();

        document.body.classList.add('auth-mode');
        document.getElementById('login-screen').style.display = 'flex';
        document.querySelector('.sidebar').style.display = 'none';
        document.querySelector('.content').style.display = 'none';
    }
});
