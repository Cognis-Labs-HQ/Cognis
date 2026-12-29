import { escapeHtml } from "../../reuse/escape-html.js";
import { renderInfoTooltip } from "../../reuse/info-tooltip.js";
import { createCollapsibleSectionComposer } from "../../reuse/collapsible-section-composer.js";

function resolveAdapterId(adapter) {
    return adapter.senderId ?? adapter.id;
}

function isAdapterEnabled(adapter) {
    return Boolean(adapter.active ?? adapter.enabled);
}

function getStatePill(status, i18n) {
    if (status === "active" || status === "enabled") {
        return {
            label: i18n.translate("ui.app.admin.state.active"),
            className: "pill-active",
        };
    }
    if (status === "available") {
        return {
            label: i18n.translate("ui.app.admin.state.available"),
            className: "pill-available",
        };
    }
    return {
        label: i18n.translate("ui.app.admin.state.disabled"),
        className: "pill-disabled",
    };
}

function resolveComponentHealth(healthStatus, componentType, componentId) {
    const contributions = Array.isArray(healthStatus?.contributions)
        ? healthStatus.contributions
        : [];
    return contributions.find(
        (contribution) =>
            contribution.componentType === componentType &&
            contribution.componentId === componentId,
    );
}

function renderHealthLight(componentHealth, isActive, escapeHtml, i18n) {
    if (!isActive || !componentHealth) {
        return '<span class="component-health-light-spacer" aria-hidden="true"></span>';
    }
    const status = ["ok", "warning", "error"].includes(componentHealth.status)
        ? componentHealth.status
        : "warning";
    const title = componentHealth.message
        ? ` title="${escapeHtml(componentHealth.message)}"`
        : "";
    return `<span class="component-health-light component-health-light--${status}" role="img" aria-label="${escapeHtml(i18n.translate(status === "ok" ? "ui.reuse.healthy" : `ui.reuse.${status}`))}"${title}></span>`;
}

function renderAdapterDetailsList(
    adapter,
    adapterId,
    componentResolver,
    i18n,
    escapeHtml,
) {
    const pairs = [
        [i18n.translate("ui.reuse.id"), escapeHtml(adapterId)],
        [
            i18n.translate("ui.reuse.version"),
            escapeHtml(
                adapter.version ?? i18n.translate("ui.app.admin.unknown"),
            ),
        ],
        [
            i18n.translate("ui.app.admin.publisher"),
            escapeHtml(
                adapter.publisher || i18n.translate("ui.app.admin.unknown"),
            ),
        ],
    ];
    if (adapter.requires?.length) {
        pairs.push([
            i18n.translate("ui.app.admin.gateway.dependencies"),
            renderDependencyLinks(
                adapter.requires,
                componentResolver,
                i18n,
                escapeHtml,
            ),
        ]);
    }
    return renderDetailRows(pairs);
}

function renderDetailRows(pairs) {
    return pairs
        .map(
            ([key, value]) =>
                `<li class="module-detail-item"><span class="module-detail-key">${key}</span><span class="module-detail-value">${value}</span></li>`,
        )
        .join("");
}

export function createComponentDependencyResolver(modules, gateways, adapters) {
    const componentsByUuid = new Map();
    modules.forEach((moduleRecord) => {
        if (!moduleRecord.uuid) return;
        componentsByUuid.set(moduleRecord.uuid, {
            name: moduleRecord.name,
            href: `/administration/modules/${encodeURIComponent(moduleRecord.uuid)}`,
        });
    });
    gateways.forEach((gateway) => {
        if (!gateway.uuid) return;
        componentsByUuid.set(gateway.uuid, {
            name: gateway.name,
            href: `#gateway-${gateway.id}`,
            scrollTarget: `gateway-${gateway.id}`,
        });
    });
    adapters.forEach((adapter) => {
        if (!adapter.uuid) return;
        const adapterId = resolveAdapterId(adapter);
        const gatewayId = adapter._gatewayId ?? adapter.gateway;
        const target = buildScrollTargetId(gatewayId, adapterId);
        componentsByUuid.set(adapter.uuid, {
            name: adapter.name ?? adapterId,
            href: `#${target}`,
            scrollTarget: target,
        });
    });
    return (uuid) => componentsByUuid.get(uuid) ?? null;
}

function renderDependencyLinks(ids, componentResolver, i18n, escapeHtml) {
    if (!ids || ids.length === 0) {
        return i18n.translate("ui.app.admin.gateway.no_dependencies");
    }
    return ids
        .map((uuid) => {
            const dependency = componentResolver(uuid);
            if (!dependency) return escapeHtml(uuid);
            const scrollAttribute = dependency.scrollTarget
                ? ` data-scroll-to="${escapeHtml(dependency.scrollTarget)}"`
                : "";
            return `<a class="dependency-link" href="${escapeHtml(dependency.href)}"${scrollAttribute}>${escapeHtml(dependency.name)}</a>`;
        })
        .join(", ");
}

function renderGatewayDetailsList(
    gateway,
    componentResolver,
    healthStatus,
    i18n,
    escapeHtml,
) {
    const pairs = [
        [i18n.translate("ui.reuse.id"), escapeHtml(gateway.id)],
        [i18n.translate("ui.reuse.version"), escapeHtml(gateway.version ?? "")],
        [
            i18n.translate("ui.app.admin.publisher"),
            escapeHtml(
                gateway.publisher || i18n.translate("ui.app.admin.unknown"),
            ),
        ],
        [
            i18n.translate("ui.app.admin.gateway.required"),
            gateway.required
                ? i18n.translate("ui.reuse.true")
                : i18n.translate("ui.reuse.false"),
        ],
    ];
    if (gateway.description) {
        pairs.push([
            i18n.translate("ui.app.admin.description"),
            escapeHtml(gateway.description),
        ]);
    }
    pairs.push([
        i18n.translate("ui.app.admin.gateway.dependencies"),
        renderDependencyLinks(
            gateway.requires,
            componentResolver,
            i18n,
            escapeHtml,
        ),
    ]);
    return renderDetailRows(pairs);
}

export function buildScrollTargetId(gatewayId, adapterId) {
    return adapterId
        ? `adapter-${gatewayId}:${adapterId}`
        : `gateway-${gatewayId}`;
}

function renderInlineAdapters(
    adapters,
    gatewayId,
    isGatewayDisabled,
    i18n,
    escapeHtml,
    healthStatus,
    componentResolver,
) {
    if (!adapters || adapters.length === 0) return "";
    const sectionComposer = createCollapsibleSectionComposer({
        escapeHtml,
        detailsLabel: i18n.translate("ui.reuse.details"),
    });
    const rows = sectionComposer.render(
        adapters.map((adapter) => {
            const adapterId = resolveAdapterId(adapter);
            const isActive = isAdapterEnabled(adapter);
            const isLocked = Boolean(adapter.locked);
            const configurable =
                adapter.hasSettings ||
                adapter.configPopupScriptUrl ||
                (Array.isArray(adapter.schema) &&
                    adapter.schema.some(
                        (field) =>
                            typeof field?.key === "string" &&
                            field.key.trim() &&
                            field.key !== "enabled",
                    ));
            return {
                id: `${gatewayId}:${adapterId}`,
                className: "module-row adapter-inline-row",
                summaryClassName: "adapter-inline-summary",
                controlsClassName:
                    "module-row-controls adapter-inline-controls",
                contentClassName: "module-meta adapter-inline-meta",
                attributesHtml: `data-adapter-id="${escapeHtml(adapterId)}" data-gateway-id="${escapeHtml(gatewayId)}"${configurable ? " data-tutorial-configurable data-settings-popup" : ""}`,
                titleHtml: `<span class="adapter-inline-name"${configurable ? ` title="${escapeHtml(i18n.translate("ui.reuse.settings"))}"` : ""}><strong>${escapeHtml(adapter.name ?? adapterId)}</strong></span>`,
                controlsHtml: `
              <span class="state-pill ${isActive ? "pill-active" : "pill-disabled"}">${isActive ? i18n.translate("ui.app.admin.state.active") : i18n.translate("ui.app.admin.state.disabled")}</span>
              ${renderHealthLight(resolveComponentHealth(healthStatus, "adapter", `${gatewayId}:${adapterId}`) ?? resolveComponentHealth(healthStatus, "adapter", adapterId) ?? (isActive ? { status: "ok" } : null), isActive, escapeHtml, i18n)}
              <label class="switch switch--inline" title="${escapeHtml(i18n.translate("ui.app.admin.toggle_adapter"))}">
                <input type="checkbox" class="adapter-toggle"
                  aria-label="${escapeHtml(i18n.translate("ui.app.admin.toggle_adapter"))}: ${escapeHtml(adapter.name ?? adapterId)}"
                  data-adapter="${escapeHtml(adapterId)}"
                  data-gateway="${escapeHtml(gatewayId)}"
                  ${isActive ? "checked" : ""}
                  ${isGatewayDisabled || isLocked ? "disabled" : ""} />
                <span class="slider"></span>
              </label>
              `,
                contentHtml: `<ul class="module-details">${renderAdapterDetailsList(adapter, adapterId, componentResolver, i18n, escapeHtml)}</ul>`,
            };
        }),
    );
    return `
      <div class="gateway-adapters-section">
        <span class="gateway-adapters-label">${i18n.translate("ui.app.admin.adapters")}</span>
        <div class="gateway-adapters-inline">${rows}</div>
      </div>
    `;
}

function renderGatewaysContent(gateways, allAdapters, dependencies) {
    const { i18n, escapeHtml, healthStatus, componentResolver } = dependencies;
    if (!gateways.length) {
        return `<p>${i18n.translate("ui.app.admin.no_gateways")}</p>`;
    }
    const toggleTitle = i18n.translate("ui.app.admin.toggle_gateway");
    const adaptersByGatewayId = new Map();
    for (const adapter of allAdapters) {
        const gatewayId = adapter._gatewayId;
        if (!adaptersByGatewayId.has(gatewayId)) {
            adaptersByGatewayId.set(gatewayId, []);
        }
        adaptersByGatewayId.get(gatewayId).push(adapter);
    }
    const sectionComposer = createCollapsibleSectionComposer({
        escapeHtml,
        detailsLabel: i18n.translate("ui.reuse.details"),
    });
    return sectionComposer.render(
        gateways.map((gateway) => {
            const pill = getStatePill(gateway.status ?? "active", i18n);
            const isEnabled = (gateway.status ?? "active") !== "disabled";
            const isGatewayDisabled = !isEnabled;
            const gatewayAdapters = gateway.hasAdapters
                ? (adaptersByGatewayId.get(gateway.id) ?? [])
                : [];
            const healthLight = renderHealthLight(
                resolveComponentHealth(healthStatus, "gateway", gateway.id),
                isEnabled,
                escapeHtml,
                i18n,
            );
            const managedTooltip =
                gateway.id === "db"
                    ? renderInfoTooltip(
                          i18n.translate("ui.app.admin.db_managed_by_docker"),
                          i18n.translate("ui.reuse.more_information"),
                          "db-gateway-managed-by-docker",
                      )
                    : "";

            return {
                id: gateway.id,
                className: "module-row",
                summaryClassName: "module-row-summary",
                controlsClassName: "module-row-controls",
                contentClassName: "module-meta",
                attributesHtml: `data-gateway="${escapeHtml(gateway.id)}"`,
                titleHtml: `<span class="module-row-title"><strong>${escapeHtml(gateway.name)}</strong>${managedTooltip}</span>`,
                controlsHtml: `
              <span class="state-pill ${pill.className}">${pill.label}</span>
              ${healthLight}
              <label class="switch switch--inline" title="${escapeHtml(toggleTitle)}">
                <input type="checkbox" aria-label="${escapeHtml(toggleTitle)}: ${escapeHtml(gateway.name)}" data-gateway="${escapeHtml(gateway.id)}" ${isEnabled ? "checked" : ""} ${gateway.required ? "disabled" : ""} />
                <span class="slider"></span>
              </label>
              `,
                contentHtml: `
            <ul class="module-details">${renderGatewayDetailsList(gateway, componentResolver, healthStatus, i18n, escapeHtml)}</ul>
            ${renderInlineAdapters(gatewayAdapters, gateway.id, isGatewayDisabled, i18n, escapeHtml, healthStatus, componentResolver)}
          `,
            };
        }),
    );
}

export function renderComponentsContent(
    modules,
    gateways,
    allAdapters,
    dependencies,
) {
    const { i18n } = dependencies;
    const componentResolver = createComponentDependencyResolver(
        modules,
        gateways,
        allAdapters,
    );
    return `
    <div class="components-section">
      <h3 class="components-section-heading">${i18n.translate("ui.app.admin.gateways")}</h3>
      <div class="components-section-body">
        ${renderGatewaysContent(gateways, allAdapters, { ...dependencies, componentResolver })}
      </div>
    </div>
  `;
}

function renderIntegrityContent(integrityRows, i18n) {
    if (!integrityRows.length) {
        return `<p>${i18n.translate("ui.app.admin.no_integrity")}</p>`;
    }

    const rowsByModuleId = new Map();
    for (const row of integrityRows) {
        if (!rowsByModuleId.has(row.moduleId))
            rowsByModuleId.set(row.moduleId, []);
        rowsByModuleId.get(row.moduleId).push(row);
    }

    const sections = [];
    for (const [moduleId, rows] of rowsByModuleId) {
        const items = rows
            .map((row) => {
                const mismatchDetails =
                    row.status !== "ok"
                        ? ` (${i18n.translate("ui.app.admin.expected")} ${row.expected}, ${i18n.translate("ui.app.admin.got")} ${row.actual ?? i18n.translate("ui.app.admin.missing")})`
                        : "";
                return `<li class="integrity-${row.status}">${row.file}: ${row.status}${mismatchDetails}</li>`;
            })
            .join("");
        sections.push(`
      <div class="integrity-module">
        <h3>${moduleId}</h3>
        <ul class="integrity-list">${items}</ul>
      </div>
    `);
    }
    return sections.join("");
}

function renderHealthStatusContent(healthStatus, i18n) {
    if (!healthStatus)
        return `<p>${i18n.translate("ui.app.admin.no_integrity")}</p>`;
    const contributions = Array.isArray(healthStatus.contributions)
        ? healthStatus.contributions
        : [];
    const contributionItems = contributions
        .map(
            (contribution) =>
                `<li class="integrity-${contribution.status ?? "ok"}">${contribution.componentId ?? "component"}: ${contribution.status ?? "unknown"}${contribution.message ? ` — ${contribution.message}` : ""}</li>`,
        )
        .join("");
    return `
      <div class="integrity-module">
        <h3>${i18n.translate("ui.reuse.core")}</h3>
        <ul class="integrity-list">
          <li class="integrity-${healthStatus.status ?? "unknown"}">${escapeHtml(i18n.translate("ui.reuse.system"))}: ${escapeHtml(healthStatus.status ?? i18n.translate("ui.reuse.unknown"))}</li>
          <li>${i18n.translate("ui.app.admin.started")}: ${healthStatus.startedAt ?? "—"}</li>
        </ul>
      </div>
      <div class="integrity-module">
        <h3>${i18n.translate("ui.app.admin.components")}</h3>
        <ul class="integrity-list">${contributionItems || `<li>${i18n.translate("ui.app.admin.none")}</li>`}</ul>
      </div>
    `;
}

export function renderStatusContent(healthStatus, integrityRows, i18n) {
    return `
      <div class="components-section" data-component-health>
        <h3 class="components-section-heading">${i18n.translate("ui.reuse.status")}</h3>
        ${renderHealthStatusContent(healthStatus, i18n)}
      </div>
      <div class="components-section" data-component-integrity>
        <h3 class="components-section-heading">${i18n.translate("ui.reuse.file_integrity")}</h3>
        ${renderIntegrityContent(integrityRows, i18n)}
      </div>
    `;
}
