// ==UserScript==
// @name         Galley Ingredient Promote
// @namespace    http://mavenmeals.com/
// @version      1.9
// @description  Add a "Create Recipe" button on Galley ingredient pages
// @author       owlhollowintegrations.com
// @match        https://app.galleysolutions.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @connect      pyj3tyafb1.execute-api.us-east-1.amazonaws.com
// @updateURL    https://raw.githubusercontent.com/maven-meals/userscripts/main/galley-ingredient-promote.user.js
// @downloadURL  https://raw.githubusercontent.com/maven-meals/userscripts/main/galley-ingredient-promote.user.js
// ==/UserScript==

(function() {
    'use strict';

    // Configuration
    const API_ENDPOINT = 'https://pyj3tyafb1.execute-api.us-east-1.amazonaws.com/prod/promote-ingredient';

    // The API requires an x-api-key header (MAV-991). The key is NOT in this file:
    // Tampermonkey stores it per browser. The first click asks for it once.
    const API_KEY_NAME = 'promoteApiKey';

    function getApiKey() {
        let key = GM_getValue(API_KEY_NAME, '');
        if (!key) {
            key = (window.prompt('Paste the promote-ingredient API key (one-time setup):') || '').trim();
            if (key) {
                GM_setValue(API_KEY_NAME, key);
            }
        }
        return key;
    }

    // Add custom styles
    GM_addStyle(`
        .promote-btn {
            background-color: #4CAF50;
            border: none;
            color: white;
            padding: 8px 16px;
            text-align: center;
            text-decoration: none;
            display: inline-block;
            font-size: 14px;
            font-weight: 500;
            margin: 4px 8px;
            cursor: pointer;
            border-radius: 4px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            transition: background-color 0.2s;
        }
        .promote-btn:hover {
            background-color: #45a049;
        }
        .promote-btn:disabled {
            background-color: #cccccc;
            cursor: not-allowed;
        }
        .promote-btn.loading {
            background-color: #888888;
        }
        .promote-modal {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background-color: rgba(0,0,0,0.5);
            display: flex;
            justify-content: center;
            align-items: center;
            z-index: 10000;
        }
        .promote-modal-content {
            background-color: white;
            padding: 24px;
            border-radius: 8px;
            max-width: 500px;
            width: 90%;
            box-shadow: 0 4px 20px rgba(0,0,0,0.3);
        }
        .promote-modal h3 {
            margin: 0 0 16px 0;
            font-size: 18px;
            color: #333;
        }
        .promote-modal p {
            margin: 0 0 16px 0;
            color: #666;
            line-height: 1.5;
        }
        .promote-modal-buttons {
            display: flex;
            gap: 8px;
            justify-content: flex-end;
        }
        .promote-modal-btn {
            padding: 8px 16px;
            border-radius: 4px;
            font-size: 14px;
            cursor: pointer;
            border: 1px solid #ccc;
        }
        .promote-modal-btn.primary {
            background-color: #4CAF50;
            color: white;
            border: none;
        }
        .promote-modal-btn.secondary {
            background-color: #f5f5f5;
            color: #333;
        }
        .promote-modal-btn.link {
            background-color: #2196F3;
            color: white;
            border: none;
        }
        .promote-modal input[type="text"] {
            width: 100%;
            padding: 8px;
            margin: 8px 0 16px 0;
            border: 1px solid #ccc;
            border-radius: 4px;
            font-size: 14px;
            box-sizing: border-box;
        }
    `);

    // Extract ingredient ID from URL
    function getIngredientId() {
        const path = window.location.pathname;
        const match = path.match(/\/ingredients\/([^/?]+)/);
        return match ? match[1] : null;
    }

    // Helper to create element with properties
    function createElement(tag, props = {}, children = []) {
        const el = document.createElement(tag);
        Object.entries(props).forEach(([key, value]) => {
            if (key === 'className') {
                el.className = value;
            } else if (key === 'style' && typeof value === 'object') {
                Object.assign(el.style, value);
            } else if (key.startsWith('on') && typeof value === 'function') {
                el.addEventListener(key.slice(2).toLowerCase(), value);
            } else {
                el[key] = value;
            }
        });
        children.forEach(child => {
            if (typeof child === 'string') {
                el.appendChild(document.createTextNode(child));
            } else if (child) {
                el.appendChild(child);
            }
        });
        return el;
    }

    // Create modal container
    function createModal() {
        const modal = createElement('div', { className: 'promote-modal' });
        const content = createElement('div', { className: 'promote-modal-content' });
        modal.appendChild(content);

        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });

        document.body.appendChild(modal);
        return { modal, content };
    }

    // Create button row
    function createButtonRow(buttons) {
        const row = createElement('div', { className: 'promote-modal-buttons' });
        buttons.forEach(btn => row.appendChild(btn));
        return row;
    }

    // Show duplicate recipe dialog
    function showDuplicateDialog(data) {
        const { modal, content } = createModal();

        const title = createElement('h3', {}, ['Recipe Already Exists']);

        const p1 = createElement('p', {}, [
            'A recipe named "',
            createElement('strong', {}, [data.existingRecipe.name]),
            '" already exists.'
        ]);

        const p2 = createElement('p', {}, ['Would you like to:']);

        const cancelBtn = createElement('button', {
            className: 'promote-modal-btn secondary',
            onClick: () => modal.remove()
        }, ['Cancel']);

        const viewBtn = createElement('button', {
            className: 'promote-modal-btn link',
            onClick: () => {
                window.open(data.existingRecipe.url, '_blank');
                modal.remove();
            }
        }, ['View Existing']);

        const suffixBtn = createElement('button', {
            className: 'promote-modal-btn primary',
            onClick: () => {
                modal.remove();
                showSuffixDialog(data.ingredient.name);
            }
        }, ['Create with Suffix']);

        content.appendChild(title);
        content.appendChild(p1);
        content.appendChild(p2);
        content.appendChild(createButtonRow([cancelBtn, viewBtn, suffixBtn]));
    }

    // Show suffix input dialog
    function showSuffixDialog(ingredientName) {
        const { modal, content } = createModal();

        const title = createElement('h3', {}, ['Add Name Suffix']);
        const p1 = createElement('p', {}, ['Enter a suffix to add to the recipe name:']);

        const input = createElement('input', {
            type: 'text',
            value: ' (Promoted)',
            placeholder: 'e.g., (Promoted)'
        });

        const previewSpan = createElement('span', { id: 'suffix-preview' }, [' (Promoted)']);
        const preview = createElement('p', { style: { fontSize: '12px', color: '#888' } }, [
            'Preview: ',
            createElement('strong', {}, [ingredientName, previewSpan])
        ]);

        input.addEventListener('input', () => {
            previewSpan.textContent = input.value;
        });

        const cancelBtn = createElement('button', {
            className: 'promote-modal-btn secondary',
            onClick: () => modal.remove()
        }, ['Cancel']);

        const createBtn = createElement('button', {
            className: 'promote-modal-btn primary',
            onClick: () => {
                const suffix = input.value;
                modal.remove();
                promoteIngredient(suffix);
            }
        }, ['Create Recipe']);

        content.appendChild(title);
        content.appendChild(p1);
        content.appendChild(input);
        content.appendChild(preview);
        content.appendChild(createButtonRow([cancelBtn, createBtn]));
    }

    // Show success dialog
    function showSuccessDialog(data) {
        const { modal, content } = createModal();

        const title = createElement('h3', {}, ['Recipe Created!']);
        const p1 = createElement('p', {}, [
            'Successfully created recipe "',
            createElement('strong', {}, [data.recipe.name]),
            '" from ingredient "' + data.ingredient.name + '".'
        ]);

        const closeBtn = createElement('button', {
            className: 'promote-modal-btn secondary',
            onClick: () => modal.remove()
        }, ['Close']);

        const openBtn = createElement('button', {
            className: 'promote-modal-btn primary',
            onClick: () => {
                window.open(data.recipe.url, '_blank');
                modal.remove();
            }
        }, ['Open Recipe']);

        content.appendChild(title);
        content.appendChild(p1);
        content.appendChild(createButtonRow([closeBtn, openBtn]));
    }

    // Show error dialog
    function showErrorDialog(message) {
        const { modal, content } = createModal();

        const title = createElement('h3', {}, ['Error']);
        const p1 = createElement('p', { style: { color: '#d32f2f' } }, [message]);

        const closeBtn = createElement('button', {
            className: 'promote-modal-btn secondary',
            onClick: () => modal.remove()
        }, ['Close']);

        content.appendChild(title);
        content.appendChild(p1);
        content.appendChild(createButtonRow([closeBtn]));
    }

    // Promote ingredient to recipe
    function promoteIngredient(nameSuffix = '') {
        const ingredientId = getIngredientId();
        if (!ingredientId) {
            showErrorDialog('Could not extract ingredient ID from URL');
            return;
        }

        const apiKey = getApiKey();
        if (!apiKey) {
            showErrorDialog('No API key set. Click Create Recipe again to enter it.');
            return;
        }

        const button = document.querySelector('.promote-btn');
        if (button) {
            button.disabled = true;
            button.textContent = 'CREATING...';
            button.classList.add('loading');
        }

        const requestBody = { ingredientId };
        if (nameSuffix) {
            requestBody.nameSuffix = nameSuffix;
        }

        GM_xmlhttpRequest({
            method: 'POST',
            url: API_ENDPOINT,
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': apiKey
            },
            data: JSON.stringify(requestBody),
            onload: function(response) {
                if (button) {
                    button.disabled = false;
                    button.textContent = 'CREATE RECIPE';
                    button.classList.remove('loading');
                }

                // 401 or 403 comes from the key check, so drop the stored key.
                // The next click asks for it again.
                if (response.status === 401 || response.status === 403) {
                    GM_deleteValue(API_KEY_NAME);
                    showErrorDialog('The API key was rejected. Click Create Recipe again to enter it.');
                    return;
                }

                try {
                    const data = JSON.parse(response.responseText);

                    if (data.success) {
                        showSuccessDialog(data);
                    } else if (data.duplicate) {
                        showDuplicateDialog(data);
                    } else {
                        showErrorDialog(data.error || 'Unknown error occurred');
                    }
                } catch (e) {
                    showErrorDialog('Failed to parse response: ' + e.message);
                }
            },
            onerror: function(error) {
                if (button) {
                    button.disabled = false;
                    button.textContent = 'CREATE RECIPE';
                    button.classList.remove('loading');
                }
                showErrorDialog('Network error: ' + (error.statusText || 'Connection failed'));
            }
        });
    }

    // Find insertion point and add button
    function addPromoteButton() {
        // Don't add if already exists
        if (document.querySelector('.promote-btn')) {
            return;
        }

        // Look for the ACTIONS button - try multiple strategies
        let actionsButton = null;
        let insertionContainer = null;

        // Strategy 1: Find button containing "ACTIONS" text
        const allButtons = document.querySelectorAll('button');
        for (const btn of allButtons) {
            const text = btn.textContent.trim().toUpperCase();
            if (text === 'ACTIONS' || text.includes('ACTIONS')) {
                actionsButton = btn;
                break;
            }
        }

        // Strategy 2: Look for common button container patterns in Material UI / React apps
        if (!actionsButton) {
            // Try finding button groups or toolbars
            const buttonGroups = document.querySelectorAll('[class*="ButtonGroup"], [class*="button-group"], [class*="Toolbar"], [class*="toolbar"], [class*="actions"]');
            for (const group of buttonGroups) {
                const buttons = group.querySelectorAll('button');
                if (buttons.length > 0) {
                    insertionContainer = group;
                    break;
                }
            }
        }

        // Strategy 3: Look for header/toolbar area with buttons
        if (!actionsButton && !insertionContainer) {
            // Find the page header area - usually contains action buttons
            const headers = document.querySelectorAll('header, [class*="Header"], [class*="header"], [class*="PageHeader"]');
            for (const header of headers) {
                const buttons = header.querySelectorAll('button');
                if (buttons.length > 0) {
                    insertionContainer = header;
                    // Find the last button in the header to insert near
                    actionsButton = buttons[buttons.length - 1];
                    break;
                }
            }
        }

        const promoteBtn = createElement('button', {
            className: 'promote-btn',
            onClick: () => promoteIngredient()
        }, ['CREATE RECIPE']);

        // Insert the button
        if (actionsButton && actionsButton.parentNode) {
            // Insert before the ACTIONS button
            actionsButton.parentNode.insertBefore(promoteBtn, actionsButton);
        } else if (insertionContainer) {
            // Append to the found container
            insertionContainer.appendChild(promoteBtn);
        } else {
            // Last resort: find any button container near the top of main content
            const main = document.querySelector('main');
            if (main) {
                // Look for first div with buttons
                const firstButtonContainer = main.querySelector('div:has(button)');
                if (firstButtonContainer) {
                    firstButtonContainer.appendChild(promoteBtn);
                } else {
                    // Absolute fallback - create floating button in top right
                    promoteBtn.style.position = 'fixed';
                    promoteBtn.style.top = '80px';
                    promoteBtn.style.right = '20px';
                    promoteBtn.style.zIndex = '9999';
                    document.body.appendChild(promoteBtn);
                }
            }
        }

        // Log for debugging
        console.log('[Galley Promote] Button added. Actions button found:', !!actionsButton, 'Container found:', !!insertionContainer);
    }

    // Check if current URL is a specific ingredient page (not list page)
    function isIngredientDetailPage() {
        const path = window.location.pathname;
        // Must match /ingredients/{id} pattern where id is a base64-encoded string
        // List page is just /ingredients (with optional trailing slash)
        // Detail page is /ingredients/{base64-id}

        // First, reject the list page patterns
        if (path === '/ingredients' || path === '/ingredients/') {
            return false;
        }

        // Check for detail page pattern: /ingredients/ followed by base64 ID
        // Base64 IDs typically start with letters and contain alphanumeric, +, /, =
        const match = path.match(/^\/ingredients\/([A-Za-z0-9+/=]+)/);
        if (!match) {
            return false;
        }

        // Verify it looks like a base64 encoded ID (Galley IDs are base64)
        const potentialId = match[1];
        // Galley ingredient IDs decode to "ingredient:12345" format
        // They're typically 20+ characters when base64 encoded
        return potentialId.length >= 10;
    }

    // Handle navigation change
    function handleNavigation() {
        // Remove existing button
        const existingBtn = document.querySelector('.promote-btn');
        if (existingBtn) {
            existingBtn.remove();
        }
        // Add button if on ingredient detail page (with retries for SPA rendering)
        if (isIngredientDetailPage()) {
            setTimeout(addPromoteButton, 100);
            setTimeout(addPromoteButton, 300);
            setTimeout(addPromoteButton, 600);
            setTimeout(addPromoteButton, 1000);
        }
    }

    // Wait for page to load and add button
    function init() {
        // Try to add button if on ingredient detail page
        if (isIngredientDetailPage()) {
            addPromoteButton();
        }

        // Intercept pushState and replaceState for SPA navigation detection
        const originalPushState = history.pushState;
        const originalReplaceState = history.replaceState;

        history.pushState = function(...args) {
            originalPushState.apply(this, args);
            console.log('[Galley Promote] pushState detected');
            handleNavigation();
        };

        history.replaceState = function(...args) {
            originalReplaceState.apply(this, args);
            console.log('[Galley Promote] replaceState detected');
            handleNavigation();
        };

        // Listen for popstate (browser back/forward)
        window.addEventListener('popstate', () => {
            console.log('[Galley Promote] popstate detected');
            handleNavigation();
        });

        // Also observe DOM changes as backup
        const observer = new MutationObserver(() => {
            if (isIngredientDetailPage() && !document.querySelector('.promote-btn')) {
                addPromoteButton();
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        // Retry a few times in case of slow loading on initial page
        if (isIngredientDetailPage()) {
            setTimeout(addPromoteButton, 1000);
            setTimeout(addPromoteButton, 2000);
        }

        console.log('[Galley Promote] Initialized, watching for navigation');
    }

    // Start when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
