(function () {
    const API_BASE = '/api/items';
    let items = [];
    let activeItemId = null;
    let currentFilter = '';

    document.addEventListener('DOMContentLoaded', boot);

    async function boot() {
        const initialItems = readInitialItemsFromHtml();
        installShell();
        try {
            const remoteItems = await fetchJson(API_BASE);
            if (Array.isArray(remoteItems) && remoteItems.length) {
                items = remoteItems;
            } else {
                items = await bootstrapDatabase(initialItems);
            }
        } catch (error) {
            items = initialItems;
            showNotice('API indisponível. A página abriu em modo somente visual; rode pelo server.js para salvar edições.');
        }
        renderAll();
    }

    function readInitialItemsFromHtml() {
        return Array.from(document.querySelectorAll('.main-row')).map((row) => {
            const id = row.querySelector('.id-badge')?.textContent.trim() || '';
            const address = row.querySelector('td:nth-child(2) strong')?.textContent.trim() || '';
            const coordText = row.querySelector('.coords-text')?.textContent || '';
            const coords = coordText.match(/-?\d+\.\d+/g) || [];
            const type = row.querySelector('.badge')?.textContent.trim() || '';
            const streetViewUrl = row.querySelector('.btn-street')?.getAttribute('href') || '';
            const justification = document.querySelector(`#desc-${cssEscape(id)} p`)?.textContent.trim() || '';
            const section = row.closest('.panel')?.id || 'forum';

            return {
                id,
                section,
                address,
                latitude: coords[0] || '',
                longitude: coords[1] || '',
                type,
                streetViewUrl,
                justification,
                editedBy: '',
                checkedOk: false,
                checkedBy: '',
                updatedAt: ''
            };
        }).filter((item) => item.id);
    }

    function installShell() {
        const container = document.querySelector('.container');
        const notice = document.createElement('div');
        notice.id = 'app-notice';
        notice.className = 'app-notice';
        container.insertBefore(notice, container.firstChild);

        const toolbar = document.createElement('div');
        toolbar.className = 'toolbar';
        toolbar.innerHTML = `
            <strong>Conferência dos pontos</strong>
            <input id="filter-input" type="search" placeholder="Filtrar por ID, endereço, tipo ou conferente">
        `;
        container.insertBefore(toolbar, document.querySelector('.tabs'));
        document.getElementById('filter-input').addEventListener('input', (event) => {
            currentFilter = event.target.value.trim().toLowerCase();
            renderAll();
        });

        document.body.insertAdjacentHTML('beforeend', `
            <div id="edit-backdrop" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-title">
                <div class="modal">
                    <form id="edit-form">
                        <div class="modal-header">
                            <h2 id="edit-title">Editar ponto</h2>
                            <button class="modal-close" type="button" aria-label="Fechar" data-close-modal>&times;</button>
                        </div>
                        <div class="modal-body">
                            <div class="form-grid">
                                <label>ID<input id="field-id" name="id" readonly></label>
                                <label>Ponto / endereço<input id="field-address" name="address" required></label>
                                <div class="coords-grid">
                                    <label>Latitude<input id="field-latitude" name="latitude" inputmode="decimal"></label>
                                    <label>Longitude<input id="field-longitude" name="longitude" inputmode="decimal"></label>
                                </div>
                                <label>Tipo de ativo
                                    <select id="field-type" name="type">
                                        <option>FIXA</option>
                                        <option>LPR (HÉLIOS)</option>
                                        <option>LPR + FIXA</option>
                                        <option>LPR + PTZ</option>
                                        <option>PTZ</option>
                                    </select>
                                </label>
                                <label>Link do Street View<input id="field-streetViewUrl" name="streetViewUrl"></label>
                                <label>Justificativa<textarea id="field-justification" name="justification" required></textarea></label>
                                <label>Nome de quem editou<input id="field-editedBy" name="editedBy" autocomplete="name"></label>
                                <div class="check-row">
                                    <input id="field-checkedOk" name="checkedOk" type="checkbox">
                                    <label for="field-checkedOk">Ponto conferido e aprovado como OK</label>
                                </div>
                                <label>Nome de quem conferiu<input id="field-checkedBy" name="checkedBy" autocomplete="name"></label>
                            </div>
                            <div class="preview-card">
                                <iframe id="street-preview" title="Prévia do Street View" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
                                <div class="preview-actions">
                                    <span class="coords-text" id="preview-coords"></span>
                                    <a class="btn-action btn-street" id="preview-link" target="_blank" rel="noreferrer">Abrir mapa ↗</a>
                                </div>
                            </div>
                        </div>
                        <div class="modal-footer">
                            <span class="save-state" id="save-state"></span>
                            <button type="button" class="btn-action btn-just" data-close-modal>Cancelar</button>
                            <button type="submit" class="btn-action btn-edit">Salvar</button>
                        </div>
                    </form>
                </div>
            </div>
        `);

        document.querySelectorAll('[data-close-modal]').forEach((button) => {
            button.addEventListener('click', closeModal);
        });
        document.getElementById('edit-backdrop').addEventListener('click', (event) => {
            if (event.target.id === 'edit-backdrop') closeModal();
        });
        document.getElementById('edit-form').addEventListener('submit', saveActiveItem);
        ['field-latitude', 'field-longitude', 'field-streetViewUrl'].forEach((id) => {
            document.getElementById(id).addEventListener('input', updatePreviewFromForm);
        });
    }

    function renderAll() {
        ['forum', 'municipal'].forEach((section) => renderSection(section));
    }

    function renderSection(section) {
        const tbody = document.querySelector(`#${section} tbody`);
        if (!tbody) return;

        const rows = items.filter((item) => item.section === section && matchesFilter(item));
        tbody.innerHTML = rows.map((item) => `
            <tr class="main-row" onclick="toggleAccordion('${escapeAttribute(item.id)}')">
                <td><span class="id-badge">${escapeHtml(item.id)}</span></td>
                <td><strong>${escapeHtml(item.address)}</strong><br><small class="coords-text">Coord: ${escapeHtml(formatCoords(item))}</small></td>
                <td><span class="badge ${typeClass(item.type)}">${escapeHtml(item.type)}</span></td>
                <td>
                    <span class="status-pill ${item.checkedOk ? 'status-ok' : 'status-pending'}">${item.checkedOk ? 'OK' : 'Pendente'}</span>
                    <span class="review-meta">${escapeHtml(item.checkedBy ? `Conferido por ${item.checkedBy}` : 'Sem conferente')}</span>
                </td>
                <td style="text-align: center;">
                    <button class="btn-action btn-just" onclick="event.stopPropagation(); toggleAccordion('${escapeAttribute(item.id)}')">Justificativa ▾</button>
                    <button class="btn-action btn-preview" onclick="event.stopPropagation(); openEditor('${escapeAttribute(item.id)}')">Editar</button>
                    <a class="btn-action btn-street" href="${escapeAttribute(streetUrl(item))}" target="_blank" rel="noreferrer" onclick="event.stopPropagation();">Street View ↗</a>
                </td>
            </tr>
            <tr id="desc-${escapeAttribute(item.id)}" class="details-row">
                <td colspan="5">
                    <div class="details-content">
                        <strong>Diretriz / Vínculo REDS & Justificativa Técnico-Operacional:</strong>
                        <p style="margin-top: 5px; color: #34495e; line-height: 1.5; font-size: 13px;">${escapeHtml(item.justification)}</p>
                        <p class="review-meta">${escapeHtml(item.editedBy ? `Última edição: ${item.editedBy}` : 'Ainda não editado')} ${escapeHtml(item.updatedAt ? `em ${formatDate(item.updatedAt)}` : '')}</p>
                    </div>
                </td>
            </tr>
        `).join('');

        const header = tbody.closest('table')?.querySelector('thead tr');
        if (header && header.children.length === 4) {
            header.innerHTML = `
                <th style="width: 9%;">ID</th>
                <th style="width: 38%;">Endereço / ponto</th>
                <th style="width: 13%;">Tipo</th>
                <th style="width: 16%;">Conferência</th>
                <th style="width: 24%; text-align: center;">Ações</th>
            `;
        }
    }

    function matchesFilter(item) {
        if (!currentFilter) return true;
        return [item.id, item.address, item.type, item.justification, item.editedBy, item.checkedBy]
            .join(' ')
            .toLowerCase()
            .includes(currentFilter);
    }

    window.openEditor = function (id) {
        const item = items.find((entry) => entry.id === id);
        if (!item) return;
        activeItemId = id;
        document.getElementById('edit-title').textContent = `Editar ponto ${item.id}`;
        setValue('field-id', item.id);
        setValue('field-address', item.address);
        setValue('field-latitude', item.latitude);
        setValue('field-longitude', item.longitude);
        setValue('field-type', item.type);
        setValue('field-streetViewUrl', streetUrl(item));
        setValue('field-justification', item.justification);
        setValue('field-editedBy', item.editedBy);
        setValue('field-checkedBy', item.checkedBy);
        document.getElementById('field-checkedOk').checked = Boolean(item.checkedOk);
        document.getElementById('save-state').textContent = '';
        updatePreviewFromForm();
        document.getElementById('edit-backdrop').classList.add('open');
        document.getElementById('field-address').focus();
    };

    window.toggleAccordion = function (rowId) {
        const detailsRow = document.getElementById('desc-' + rowId);
        if (!detailsRow) return;
        if (detailsRow.classList.contains('open')) {
            detailsRow.classList.remove('open');
        } else {
            document.querySelectorAll('.details-row').forEach((row) => row.classList.remove('open'));
            detailsRow.classList.add('open');
        }
    };

    async function saveActiveItem(event) {
        event.preventDefault();
        const item = items.find((entry) => entry.id === activeItemId);
        if (!item) return;

        const updated = {
            ...item,
            address: getValue('field-address'),
            latitude: getValue('field-latitude'),
            longitude: getValue('field-longitude'),
            type: getValue('field-type'),
            streetViewUrl: getValue('field-streetViewUrl'),
            justification: getValue('field-justification'),
            editedBy: getValue('field-editedBy'),
            checkedOk: document.getElementById('field-checkedOk').checked,
            checkedBy: getValue('field-checkedBy'),
            updatedAt: new Date().toISOString()
        };

        document.getElementById('save-state').textContent = 'Salvando...';
        try {
            const saved = await fetchJson(`${API_BASE}/${encodeURIComponent(updated.id)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updated)
            });
            items = items.map((entry) => entry.id === saved.id ? saved : entry);
            renderAll();
            closeModal();
        } catch (error) {
            document.getElementById('save-state').textContent = 'Não foi possível salvar. Verifique se o server.js está rodando.';
        }
    }

    async function bootstrapDatabase(initialItems) {
        const response = await fetchJson(`${API_BASE}/bootstrap`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: initialItems })
        });
        return Array.isArray(response) ? response : initialItems;
    }

    function updatePreviewFromForm() {
        const item = {
            latitude: getValue('field-latitude'),
            longitude: getValue('field-longitude'),
            streetViewUrl: getValue('field-streetViewUrl')
        };
        const url = streetUrl(item);
        document.getElementById('preview-link').href = url;
        document.getElementById('preview-coords').textContent = formatCoords(item);
        document.getElementById('street-preview').src = streetEmbedUrl(item);
    }

    function closeModal() {
        document.getElementById('edit-backdrop').classList.remove('open');
        activeItemId = null;
    }

    function streetUrl(item) {
        if (item.streetViewUrl) return item.streetViewUrl;
        if (item.latitude && item.longitude) {
            return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(item.latitude)},${encodeURIComponent(item.longitude)}`;
        }
        return 'https://www.google.com/maps';
    }

    function streetEmbedUrl(item) {
        const parsed = parseCoordsFromStreetUrl(item.streetViewUrl);
        const lat = item.latitude || parsed.latitude;
        const lng = item.longitude || parsed.longitude;
        if (!lat || !lng) return 'about:blank';
        return `https://www.google.com/maps?q=&layer=c&cbll=${encodeURIComponent(lat)},${encodeURIComponent(lng)}&output=svembed`;
    }

    function parseCoordsFromStreetUrl(url) {
        const match = String(url || '').match(/viewpoint=([^,&]+),([^&]+)/);
        return match ? { latitude: decodeURIComponent(match[1]), longitude: decodeURIComponent(match[2]) } : {};
    }

    async function fetchJson(url, options) {
        const response = await fetch(url, options);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
    }

    function setValue(id, value) {
        document.getElementById(id).value = value || '';
    }

    function getValue(id) {
        return document.getElementById(id).value.trim();
    }

    function showNotice(message) {
        const notice = document.getElementById('app-notice');
        notice.textContent = message;
        notice.classList.add('show');
    }

    function formatCoords(item) {
        return item.latitude && item.longitude ? `${item.latitude}, ${item.longitude}` : 'sem coordenadas';
    }

    function formatDate(value) {
        return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
    }

    function typeClass(type) {
        if (String(type).includes('PTZ')) return 'bg-ptz';
        if (String(type).includes('LPR')) return 'bg-lpr';
        return 'bg-fixa';
    }

    function cssEscape(value) {
        if (window.CSS && CSS.escape) return CSS.escape(value);
        return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
    }

    function escapeHtml(value) {
        return String(value || '').replace(/[&<>"']/g, (char) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[char]);
    }

    function escapeAttribute(value) {
        return escapeHtml(value).replace(/`/g, '&#96;');
    }
})();
