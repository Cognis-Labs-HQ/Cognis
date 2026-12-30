/**
 * Reusable form builder and validator for dashboard and auth pages.
 *
 * Builds form markup from a structured field schema and attaches runtime
 * validation, required markers, invalid-state styling, and optional
 * per-criterion status alerts.
 *
 * Public exports:
 *   createFormBuilder(ctx, options) — returns a builder that can render form
 *     HTML and attach controllers for validation/value collection.
 *   bindTabbedFormValidation(form, options) — connects native validity to
 *     reusable tab/panel navigation and earliest-invalid-field focus.
 *
 * Usage:
 *   const formBuilder = createFormBuilder(
 *     { i18n, escapeHtml },
 *     {
 *       formId: 'register-form',
 *       submitLabelKey: 'ui.app.register.submit',
 *       fields: [
 *         {
 *           name: 'username',
 *           labelKey: 'ui.app.register.username',
 *           required: true,
 *           criteria: [
 *             {
 *               id: 'username-max',
 *               type: 'maxLength',
 *               value: 25,
 *               messageKey: 'ui.app.register.error.username_too_long',
 *             },
 *           ],
 *         },
 *       ],
 *     },
 *   );
 *   const html = formBuilder.render();
 *   const controller = formBuilder.attach(document.querySelector('#register-form'));
 *
 * @param {{ i18n?: { translate: (key: string) => string }, escapeHtml?: (value: string) => string, renderInfoTooltip?: (text: string, ariaLabel?: string, id?: string) => string } | undefined} ctx
 * @param {{
 *   formId: string,
 *   formClassName?: string,
 *   submitButtonClassName?: string,
 *   submitLabelKey: string,
 *   includeSubmitButton?: boolean,
 *   trustedContentHtml?: string,
 *   formAttributes?: Record<string, string|number|boolean>,
 *   fields: Array<{
 *     name: string,
 *     labelKey?: string,
 *     label?: string,
 *     labelHtml?: string, // trusted markup; callers must sanitize untrusted content
 *     type?: 'text'|'email'|'password'|'number'|'url'|'select'|'textarea'|'checkbox'|'radio',
 *     secret?: boolean,
 *     slider?: boolean,
 *     required?: boolean,
 *     disabled?: boolean,
 *     value?: string,
 *     maxCharacters?: number,
 *     className?: string,
 *     options?: Array<{ value: string, label: string, selected?: boolean, disabled?: boolean, title?: string, attributes?: Record<string, string|number|boolean> }>,
 *     floatingTitleKey?: string,
 *     attributes?: Record<string, string|number|boolean>,
 *     criteria?: Array<{
 *       id: string,
 *       type?: 'maxLength'|'pattern'|'custom',
 *       value?: number|RegExp|string,
 *       test?: (value: string, fieldValues: Record<string, string>) => boolean,
 *       messageKey: string,
 *       messageParams?: Record<string, string|number>,
 *       mode?: 'live'|'submit',
 *     }>,
 *     criteriaDisplay?: 'inline'|'floating-alert',
 *     infoTooltip?: { text: string, ariaLabel?: string, id?: string },
 *   }>,
 * }} options
 * @returns {{ render: () => string, attach: (formElement: HTMLFormElement, attachOptions?: { signal?: AbortSignal }) => { validateField: (fieldName: string, forceTouched?: boolean) => boolean, validateAll: (forceTouched?: boolean) => boolean, setFieldRequired: (fieldName: string, required: boolean) => boolean, getValues: () => Record<string, string>, detach: () => void } }}
 */

import {
    bindSecretVisibilityToggles,
    ensureSecretVisibilityStyles,
} from "./secret-visibility-toggle.js";

/**
 * Percentage threshold for showing the near-limit counter state.
 * When 10% or fewer characters remain available, near-limit styling is applied.
 */
const NEAR_LIMIT_THRESHOLD = 0.1;

export function createFormBuilder(ctx, options) {
    const i18n = ctx?.i18n;
    const escapeHtml = ctx?.escapeHtml;
    const fields = Array.isArray(options?.fields) ? options.fields : [];
    const formId = String(options?.formId ?? "").trim();
    const formClassName = String(options?.formClassName ?? "").trim();
    const submitButtonClassName = String(
        options?.submitButtonClassName ?? "btn-confirm btn-animated",
    ).trim();
    const includeSubmitButton = options?.includeSubmitButton !== false;
    const trustedContentHtml = String(options?.trustedContentHtml ?? "");
    const submitLabelKey = String(
        options?.submitLabelKey ?? "ui.reuse.save",
    ).trim();
    function renderAttribute(name, value) {
        if (value === true) {
            return ` ${escapeHtml(name)}`;
        }
        if (value === false || value == null) {
            return "";
        }
        return ` ${escapeHtml(name)}="${escapeHtml(String(value))}"`;
    }

    function resolveMessage(messageKey, messageParameters = {}) {
        let translatedMessage = i18n.translate(messageKey);
        for (const [parameterKey, parameterValue] of Object.entries(
            messageParameters,
        )) {
            translatedMessage = translatedMessage.replace(
                `{${parameterKey}}`,
                String(parameterValue),
            );
        }
        return translatedMessage;
    }

    function renderField(fieldConfig) {
        const fieldName = String(fieldConfig?.name ?? "").trim();
        if (!fieldName) {
            return "";
        }
        const type = String(fieldConfig?.type ?? "text").trim();
        const inputId = `form-builder-${fieldName}`;
        const label = fieldConfig.labelHtml
            ? ""
            : (fieldConfig.label ?? i18n.translate(fieldConfig.labelKey));
        const labelMarkup = fieldConfig.labelHtml
            ? String(fieldConfig.labelHtml)
            : escapeHtml(label);
        const required = fieldConfig.required === true;
        const disabled = fieldConfig.disabled === true;
        const maxCharacters = Number(fieldConfig.maxCharacters ?? 0);
        const hasMaxCharacters =
            Number.isFinite(maxCharacters) && maxCharacters > 0;
        const value =
            fieldConfig.value == null ? "" : String(fieldConfig.value);
        const className = String(fieldConfig.className ?? "").trim();
        const inputClassName = [
            "form-builder-input",
            String(fieldConfig.inputClassName ?? "").trim(),
        ]
            .filter(Boolean)
            .join(" ");
        const fieldClassName = className
            ? `form-builder-field ${className}`
            : "form-builder-field";
        const criteriaDisplay =
            fieldConfig.criteriaDisplay === "floating-alert"
                ? "floating-alert"
                : "inline";
        const floatingTitle = fieldConfig.floatingTitleKey
            ? resolveMessage(fieldConfig.floatingTitleKey)
            : "";

        const attributes = [];
        for (const [attributeName, attributeValue] of Object.entries(
            fieldConfig.attributes ?? {},
        )) {
            attributes.push(renderAttribute(attributeName, attributeValue));
        }
        if (required) {
            attributes.push(renderAttribute("required", true));
        }
        if (disabled) {
            attributes.push(renderAttribute("disabled", true));
        }
        if (hasMaxCharacters && type !== "select") {
            attributes.push(renderAttribute("maxlength", maxCharacters));
        }

        const requiredFlagInline = required
            ? `<span class="form-builder-required-flag" data-form-builder-required="${escapeHtml(fieldName)}" aria-hidden="true">&#160;*</span>`
            : "";
        const infoTooltip = fieldConfig.infoTooltip?.text
            ? (ctx.renderInfoTooltip?.(
                  fieldConfig.infoTooltip.text,
                  fieldConfig.infoTooltip.ariaLabel,
                  fieldConfig.infoTooltip.id,
              ) ?? "")
            : "";

        const criteriaItems = (
            Array.isArray(fieldConfig.criteria) ? fieldConfig.criteria : []
        )
            .map((criterionConfig) => {
                const criterionId = String(criterionConfig?.id ?? "").trim();
                if (!criterionId) {
                    return "";
                }
                return `<li id="form-builder-criterion-${crypto.randomUUID()}" class="form-builder-criterion-item" data-form-builder-criterion="${escapeHtml(fieldName)}:${escapeHtml(criterionId)}">${escapeHtml(resolveMessage(criterionConfig.messageKey, criterionConfig.messageParams))}</li>`;
            })
            .join("");

        const floatingAlert =
            criteriaDisplay === "floating-alert" && criteriaItems
                ? `<div class="form-builder-floating-alert" data-form-builder-floating="${escapeHtml(fieldName)}" aria-live="polite">${floatingTitle ? `<p class="form-builder-floating-title">${escapeHtml(floatingTitle)}</p>` : ""}<ul class="form-builder-criteria-list">${criteriaItems}</ul></div>`
                : "";

        const inlineCriteria =
            criteriaDisplay === "inline" && criteriaItems
                ? `<ul class="form-builder-criteria-list form-builder-criteria-list--inline">${criteriaItems}</ul>`
                : "";

        const plainInputMarkup =
            type === "radio"
                ? `<div class="form-builder-radio-group" role="radiogroup" aria-label="${escapeHtml(label)}">
            ${(Array.isArray(fieldConfig.options) ? fieldConfig.options : [])
                .map((optionConfig, optionIndex) => {
                    const optionValue = String(optionConfig?.value ?? "");
                    const optionLabel = String(optionConfig?.label ?? "");
                    const optionId = `${inputId}-${optionIndex}`;
                    const isChecked =
                        optionConfig?.selected === true ||
                        optionValue === value;
                    return `<label class="form-builder-radio-option" for="${escapeHtml(optionId)}"><input id="${escapeHtml(optionId)}" name="${escapeHtml(fieldName)}" type="radio" class="form-builder-radio-input" value="${escapeHtml(optionValue)}"${isChecked ? " checked" : ""}${attributes.join("")} /><span>${escapeHtml(optionLabel)}</span></label>`;
                })
                .join("")}
          </div>`
                : type === "select"
                  ? `<select id="${escapeHtml(inputId)}" name="${escapeHtml(fieldName)}" class="form-builder-input theme-select"${attributes.join("")}>
            ${(Array.isArray(fieldConfig.options) ? fieldConfig.options : [])
                .map((optionConfig) => {
                    const optionValue = String(optionConfig?.value ?? "");
                    const optionLabel = String(optionConfig?.label ?? "");
                    const isSelected =
                        optionConfig?.selected === true ||
                        optionValue === value;
                    const optionAttributes = [];
                    if (optionConfig?.disabled === true) {
                        optionAttributes.push(
                            renderAttribute("disabled", true),
                        );
                    }
                    if (optionConfig?.title) {
                        optionAttributes.push(
                            renderAttribute("title", optionConfig.title),
                        );
                    }
                    for (const [
                        attributeName,
                        attributeValue,
                    ] of Object.entries(optionConfig?.attributes ?? {})) {
                        optionAttributes.push(
                            renderAttribute(attributeName, attributeValue),
                        );
                    }
                    return `<option value="${escapeHtml(optionValue)}"${isSelected ? " selected" : ""}${optionAttributes.join("")}>${escapeHtml(optionLabel)}</option>`;
                })
                .join("")}
          </select>`
                  : type === "textarea"
                    ? `<textarea
          id="${escapeHtml(inputId)}"
          name="${escapeHtml(fieldName)}"
          class="form-builder-input"${attributes.join("")}
        >${escapeHtml(value)}</textarea>`
                    : `<input
          id="${escapeHtml(inputId)}"
          name="${escapeHtml(fieldName)}"
          type="${escapeHtml(fieldConfig.secret ? "password" : type)}"
          class="${escapeHtml(inputClassName)}"
          ${type === "checkbox" && value === "true" ? "checked" : `value="${escapeHtml(value)}"`}${fieldConfig.secret ? " data-secret-visibility-input" : ""}${attributes.join("")}
        />`;
        const inputMarkup = fieldConfig.secret
            ? `<span class="secret-visibility-control">${plainInputMarkup}<button type="button" class="secret-visibility-toggle" data-secret-visibility-toggle="${escapeHtml(inputId)}" aria-controls="${escapeHtml(inputId)}" aria-pressed="false" aria-label="${escapeHtml(i18n.translate("ui.reuse.toggle_secret_visibility"))}"><span class="secret-visibility-eye" aria-hidden="true"></span></button></span>`
            : fieldConfig.slider && type === "checkbox"
              ? `<label class="switch" for="${escapeHtml(inputId)}">${plainInputMarkup}<span class="slider"></span></label>`
              : plainInputMarkup;
        const counterMarkup = hasMaxCharacters
            ? `<span class="form-builder-char-counter" data-form-builder-char-counter="${escapeHtml(fieldName)}">${escapeHtml(String(value.length))} / ${escapeHtml(String(maxCharacters))}</span>`
            : "";

        const headingMarkup = `<span class="form-builder-label-heading"><span class="form-builder-label-content">${labelMarkup}</span>${requiredFlagInline}</span>`;
        const fieldLabelMarkup =
            type === "radio"
                ? `<span class="form-builder-label-text">${headingMarkup}${infoTooltip}</span>`
                : `<span class="form-builder-label-text"><label for="${escapeHtml(inputId)}">${headingMarkup}</label>${infoTooltip}</span>`;

        return `
      <div class="${fieldClassName}" data-form-builder-field="${escapeHtml(fieldName)}">
        ${fieldLabelMarkup}
        ${inputMarkup}
        ${counterMarkup}
        ${inlineCriteria}
        ${floatingAlert}
      </div>
    `;
    }

    function render() {
        const renderedFields = fields
            .map((fieldConfig) => renderField(fieldConfig))
            .join("");
        const formClassAttribute = formClassName ? ` ${formClassName}` : "";
        const formAttributes = Object.entries(options?.formAttributes ?? {})
            .map(([name, value]) => renderAttribute(name, value))
            .join("");
        const submitButtonMarkup = includeSubmitButton
            ? `<button type="submit" class="${escapeHtml(submitButtonClassName)}">${escapeHtml(i18n.translate(submitLabelKey))}</button>`
            : "";
        return `
      <form id="${escapeHtml(formId)}" class="form-builder stack${formClassAttribute}"${includeSubmitButton ? "" : ' data-form-submit="external"'}${formAttributes}>
        ${trustedContentHtml}
        ${renderedFields}
        ${submitButtonMarkup}
      </form>
    `;
    }

    function createFieldValues(formElement) {
        const fieldValues = {};
        for (const fieldConfig of fields) {
            const fieldName = String(fieldConfig?.name ?? "").trim();
            if (!fieldName) {
                continue;
            }
            const fieldInput = formElement.elements.namedItem(fieldName);
            if (
                typeof RadioNodeList !== "undefined" &&
                fieldInput instanceof RadioNodeList
            ) {
                fieldValues[fieldName] = String(fieldInput.value ?? "");
                continue;
            }
            fieldValues[fieldName] =
                fieldInput instanceof HTMLInputElement ||
                fieldInput instanceof HTMLSelectElement ||
                fieldInput instanceof HTMLTextAreaElement
                    ? fieldInput instanceof HTMLInputElement &&
                      fieldInput.type === "checkbox"
                        ? String(fieldInput.checked)
                        : String(fieldInput.value ?? "")
                    : "";
        }
        return fieldValues;
    }

    function updateFieldCharacterCounter(
        formElement,
        fieldName,
        fieldConfig,
        fieldInput,
    ) {
        const maxCharacters = Number(fieldConfig?.maxCharacters ?? 0);
        if (!Number.isFinite(maxCharacters) || maxCharacters <= 0) {
            return;
        }
        if (fieldInput.value.length > maxCharacters) {
            fieldInput.value = fieldInput.value.slice(0, maxCharacters);
        }
        const counterElement = formElement.querySelector(
            `[data-form-builder-char-counter="${fieldName}"]`,
        );
        if (!(counterElement instanceof HTMLElement)) {
            return;
        }
        const currentLength = fieldInput.value.length;
        const remainingCharacters = maxCharacters - currentLength;
        counterElement.textContent = `${currentLength} / ${maxCharacters}`;
        counterElement.classList.toggle(
            "char-counter--near-limit",
            remainingCharacters <=
                Math.ceil(maxCharacters * NEAR_LIMIT_THRESHOLD),
        );
        counterElement.classList.toggle(
            "char-counter--at-limit",
            remainingCharacters === 0,
        );
    }

    function evaluateCriterion(criterionConfig, value, fieldValues) {
        if (criterionConfig?.type === "maxLength") {
            const maxLength = Number(criterionConfig.value ?? 0);
            return Number.isFinite(maxLength)
                ? value.length <= maxLength
                : true;
        }
        if (criterionConfig?.type === "pattern") {
            if (criterionConfig.value instanceof RegExp) {
                return criterionConfig.value.test(value);
            }
            if (typeof criterionConfig.value === "string") {
                const patternExpression = new RegExp(criterionConfig.value);
                return patternExpression.test(value);
            }
            return true;
        }
        if (
            criterionConfig?.type === "custom" ||
            typeof criterionConfig?.test === "function"
        ) {
            const criterionResult = criterionConfig.test?.(value, fieldValues);
            if (criterionResult === null) {
                return null;
            }
            return criterionResult !== false;
        }
        return true;
    }

    function attach(formElement, attachOptions = {}) {
        ensureSecretVisibilityStyles();
        const detachSecretVisibility = bindSecretVisibilityToggles({
            root: formElement,
            signal: attachOptions.signal,
        });
        const touchedFieldNames = new Set();
        const validationAttributes = new Map();
        const fieldListeners = [];
        let cleanupGeneration = 0;

        function updateValidationAttributes(
            input,
            invalid,
            descriptionIds = [],
        ) {
            let previous = validationAttributes.get(input);
            if (!previous && !invalid) return;
            if (!previous) {
                previous = {
                    invalid: input.getAttribute("aria-invalid"),
                    descriptions: new Set(),
                };
                validationAttributes.set(input, previous);
            } else if (input.getAttribute("aria-invalid") !== "true") {
                previous.invalid = input.getAttribute("aria-invalid");
            }
            const descriptions = new Set(
                (input.getAttribute("aria-describedby") ?? "")
                    .split(/\s+/)
                    .filter((id) => id && !previous.descriptions.has(id)),
            );
            previous.descriptions.clear();
            for (const id of descriptionIds) {
                if (!descriptions.has(id)) previous.descriptions.add(id);
                descriptions.add(id);
            }
            if (descriptions.size) {
                input.setAttribute(
                    "aria-describedby",
                    [...descriptions].join(" "),
                );
            } else {
                input.toggleAttribute("aria-describedby", false);
            }
            if (invalid) {
                input.setAttribute("aria-invalid", "true");
            } else {
                if (input.getAttribute("aria-invalid") === "true") {
                    if (previous.invalid === null) {
                        input.toggleAttribute("aria-invalid", false);
                    } else {
                        input.setAttribute("aria-invalid", previous.invalid);
                    }
                }
                validationAttributes.delete(input);
            }
        }

        function getFieldInputs(fieldName) {
            const namedField = formElement.elements.namedItem(fieldName);
            if (
                typeof RadioNodeList !== "undefined" &&
                namedField instanceof RadioNodeList
            ) {
                return Array.from(namedField).filter(
                    (fieldInput) => fieldInput instanceof HTMLInputElement,
                );
            }
            return namedField instanceof HTMLInputElement ||
                namedField instanceof HTMLSelectElement ||
                namedField instanceof HTMLTextAreaElement
                ? [namedField]
                : [];
        }

        function updateCriterionVisualState(
            fieldName,
            fieldConfig,
            fieldValue,
            fieldValues,
            shouldForceEvaluation,
            evaluationGeneration,
        ) {
            const criteria = Array.isArray(fieldConfig.criteria)
                ? fieldConfig.criteria
                : [];
            const unmetCriterionIds = [];
            for (const criterionConfig of criteria) {
                const criterionId = String(criterionConfig?.id ?? "").trim();
                if (!criterionId) {
                    continue;
                }
                const criterionElement = formElement.querySelector(
                    `[data-form-builder-criterion="${fieldName}:${criterionId}"]`,
                );
                if (!(criterionElement instanceof HTMLElement)) {
                    continue;
                }
                const criterionMode =
                    criterionConfig.mode === "submit" ? "submit" : "live";
                const shouldEvaluateCriterion =
                    shouldForceEvaluation || criterionMode === "live";
                const criterionValid = shouldEvaluateCriterion
                    ? evaluateCriterion(
                          criterionConfig,
                          fieldValue,
                          fieldValues,
                      )
                    : null;
                if (evaluationGeneration === cleanupGeneration) {
                    criterionElement.classList.toggle(
                        "form-builder-criterion-item--met",
                        criterionValid === true,
                    );
                    criterionElement.classList.toggle(
                        "form-builder-criterion-item--unmet",
                        criterionValid === false,
                    );
                }
                if (criterionValid === false) {
                    unmetCriterionIds.push(criterionElement.id);
                }
            }
            return unmetCriterionIds;
        }

        function evaluateField(fieldName, forceTouched, evaluationGeneration) {
            if (forceTouched) {
                touchedFieldNames.add(fieldName);
            }
            const fieldConfig = fields.find(
                (entry) => entry.name === fieldName,
            );
            if (!fieldConfig) {
                return true;
            }
            const fieldInputs = getFieldInputs(fieldName);
            const fieldInput = fieldInputs.find(
                (input) =>
                    !(input instanceof HTMLInputElement) ||
                    input.type !== "radio" ||
                    input.checked,
            );
            const fallbackFieldInput = fieldInput ?? fieldInputs[0];
            if (!fallbackFieldInput) {
                return true;
            }
            if (evaluationGeneration === cleanupGeneration) {
                updateFieldCharacterCounter(
                    formElement,
                    fieldName,
                    fieldConfig,
                    fallbackFieldInput,
                );
            }
            const fieldValues = createFieldValues(formElement);
            const fieldValue = String(fieldValues[fieldName] ?? "");
            const required = fieldConfig.required === true;
            const fieldHasValue = fieldValue.trim().length > 0;
            const shouldEvaluateNow =
                forceTouched ||
                touchedFieldNames.has(fieldName) ||
                fieldValue.length > 0;
            const unmetCriterionIds = updateCriterionVisualState(
                fieldName,
                fieldConfig,
                fieldValue,
                fieldValues,
                shouldEvaluateNow,
                evaluationGeneration,
            );
            const fieldValid =
                (!required || fieldHasValue) &&
                (!shouldEvaluateNow || unmetCriterionIds.length === 0);
            if (evaluationGeneration !== cleanupGeneration) return fieldValid;
            const fieldWrapper = formElement.querySelector(
                `[data-form-builder-field="${fieldName}"]`,
            );
            if (fieldWrapper instanceof HTMLElement) {
                fieldWrapper.classList.toggle(
                    "form-builder-field--invalid",
                    !fieldValid,
                );
                fieldWrapper.classList.toggle(
                    "form-builder-field--required-empty",
                    required && !fieldHasValue,
                );
            }
            for (const input of fieldInputs) {
                const evaluatedInvalid = shouldEvaluateNow && !fieldValid;
                updateValidationAttributes(
                    input,
                    evaluatedInvalid,
                    evaluatedInvalid ? unmetCriterionIds : [],
                );
                input.classList.toggle(
                    "form-builder-input--invalid",
                    !fieldValid,
                );
            }
            return fieldValid;
        }

        function validateField(fieldName, forceTouched = false) {
            return evaluateField(fieldName, forceTouched, cleanupGeneration);
        }

        function validateAll(forceTouched = false) {
            const evaluationGeneration = cleanupGeneration;
            return fields.every((fieldConfig) =>
                evaluateField(
                    fieldConfig.name,
                    forceTouched,
                    evaluationGeneration,
                ),
            );
        }

        function setFieldRequired(fieldName, required) {
            const fieldConfig = fields.find(
                (entry) => entry.name === fieldName,
            );
            const fieldInputs = getFieldInputs(fieldName);
            if (!fieldConfig || fieldInputs.length === 0) {
                return false;
            }
            fieldConfig.required = required === true;
            for (const fieldInput of fieldInputs) {
                fieldInput.toggleAttribute("required", fieldConfig.required);
            }
            const heading = formElement.querySelector(
                `[data-form-builder-field="${CSS.escape(fieldName)}"] .form-builder-label-heading`,
            );
            const existingFlag = heading?.querySelector(
                "[data-form-builder-required]",
            );
            if (fieldConfig.required && !existingFlag) {
                const requiredFlag = document.createElement("span");
                requiredFlag.className = "form-builder-required-flag";
                requiredFlag.dataset.formBuilderRequired = fieldName;
                requiredFlag.setAttribute("aria-hidden", "true");
                requiredFlag.textContent = "\u00a0*";
                heading?.appendChild(requiredFlag);
            } else if (!fieldConfig.required) {
                existingFlag?.remove();
            }
            return validateField(fieldName, false);
        }

        const listenerOptions = attachOptions.signal
            ? { signal: attachOptions.signal }
            : undefined;
        const preventNativeSubmission = (event) => event.preventDefault();
        formElement.addEventListener(
            "submit",
            preventNativeSubmission,
            listenerOptions,
        );

        for (const fieldConfig of fields) {
            const fieldName = String(fieldConfig?.name ?? "").trim();
            if (!fieldName) {
                continue;
            }
            const fieldInputs = getFieldInputs(fieldName);
            for (const fieldInput of fieldInputs) {
                const onValueChange = () => {
                    if (String(fieldInput.value ?? "").length > 0) {
                        touchedFieldNames.add(fieldName);
                    }
                    validateField(fieldName, false);
                };
                const onBlur = () => {
                    touchedFieldNames.add(fieldName);
                    validateField(fieldName, true);
                };
                for (const [eventName, listener] of [
                    ["input", onValueChange],
                    ["change", onValueChange],
                    ["blur", onBlur],
                ]) {
                    fieldInput.addEventListener(
                        eventName,
                        listener,
                        listenerOptions,
                    );
                    fieldListeners.push(() =>
                        fieldInput.removeEventListener(eventName, listener),
                    );
                }
                updateFieldCharacterCounter(
                    formElement,
                    fieldName,
                    fieldConfig,
                    fieldInput,
                );
            }
        }

        function detach() {
            cleanupGeneration++;
            formElement.removeEventListener("submit", preventNativeSubmission);
            for (const removeListener of fieldListeners) removeListener();
            fieldListeners.length = 0;
            for (const input of validationAttributes.keys()) {
                updateValidationAttributes(input, false);
            }
            detachSecretVisibility();
            attachOptions.signal?.removeEventListener("abort", detach);
        }
        attachOptions.signal?.addEventListener("abort", detach, { once: true });
        if (attachOptions.signal?.aborted) detach();

        return {
            validateField,
            validateAll,
            setFieldRequired,
            getValues: () => createFieldValues(formElement),
            detach,
        };
    }

    return {
        render,
        attach,
    };
}

/**
 * Connect native form validity to a tabbed form interface.
 *
 * @param {HTMLFormElement} formElement Form containing tab and panel elements.
 * @param {{ tabSelector?: string, panelSelector?: string, invalidClassName?: string, resolveFocusTarget?: (invalid: HTMLElement, panelId?: string) => HTMLElement | null, signal?: AbortSignal }} options Tab behavior options.
 * @returns {{ activate: (panelId: string) => void, refresh: () => Set<string>, revealFirstInvalid: () => boolean }} Tab validation controller.
 */
export function bindTabbedFormValidation(formElement, options = {}) {
    const tabSelector = options.tabSelector ?? "[data-form-tab]";
    const panelSelector = options.panelSelector ?? "[data-form-panel]";
    const invalidClassName =
        options.invalidClassName ?? "form-builder-tab--required";
    const tabs = () => Array.from(formElement.querySelectorAll(tabSelector));
    const panels = () =>
        Array.from(formElement.querySelectorAll(panelSelector));
    const activate = (panelId) => {
        tabs().forEach((tab) => {
            const active = tab.dataset.formTab === panelId;
            tab.classList.toggle("active", active);
            tab.setAttribute("aria-selected", String(active));
        });
        panels().forEach((panel) => {
            panel.hidden = panel.dataset.formPanel !== panelId;
        });
    };
    const panelFor = (field) =>
        field.dataset.formValidationPanel ??
        field.closest(panelSelector)?.dataset.formPanel;
    const refresh = () => {
        const invalidPanels = new Set(
            Array.from(
                formElement.querySelectorAll(":invalid"),
                panelFor,
            ).filter(Boolean),
        );
        tabs().forEach((tab) => {
            const invalid = invalidPanels.has(tab.dataset.formTab);
            tab.classList.toggle(invalidClassName, invalid);
            tab.toggleAttribute("aria-invalid", invalid);
        });
        return invalidPanels;
    };
    const revealFirstInvalid = () => {
        const invalid = formElement.querySelector(":invalid");
        refresh();
        if (!invalid) return false;
        const panelId = panelFor(invalid);
        if (panelId) activate(panelId);
        const focusTarget =
            options.resolveFocusTarget?.(invalid, panelId) ?? invalid;
        focusTarget?.scrollIntoView({ block: "center", behavior: "smooth" });
        focusTarget?.focus({ preventScroll: true });
        if (focusTarget === invalid) invalid.reportValidity();
        return true;
    };
    const listenerOptions = options.signal ? { signal: options.signal } : {};
    formElement.addEventListener(
        "click",
        (event) => {
            const tab = event.target.closest(tabSelector);
            if (tab) activate(tab.dataset.formTab);
        },
        listenerOptions,
    );
    formElement.addEventListener("invalid", refresh, {
        ...listenerOptions,
        capture: true,
    });
    formElement.addEventListener("input", refresh, listenerOptions);
    formElement.addEventListener("change", refresh, listenerOptions);
    refresh();
    return { activate, refresh, revealFirstInvalid };
}
