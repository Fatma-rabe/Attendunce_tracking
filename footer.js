class GlobalFooter extends HTMLElement {
    connectedCallback() {
        const isFixed = this.hasAttribute('fixed');
        this.innerHTML = `
            <style>
                .osoul-footer {
                    width: 100%;
                    padding: 1.5rem 1rem;
                    background: var(--surface, #1e293b);
                    border-top: 1px solid var(--border, #334155);
                    text-align: center;
                    color: var(--text-muted, #94a3b8);
                    font-size: 0.8rem;
                    font-weight: 400;
                    letter-spacing: 0.3px;
                    z-index: 1000;
                    font-family: inherit;
                    ${isFixed ? 'position: absolute; bottom: 0; left: 0; background: transparent; border-top: none;' : ''}
                }
                .osoul-footer .content {
                    max-width: 1200px;
                    margin: 0 auto;
                    display: flex;
                    flex-direction: column;
                    gap: 0.4rem;
                }
                .osoul-footer strong {
                    color: var(--text-main, #f8fafc);
                    font-weight: 500;
                }
                .osoul-footer .subtext {
                    font-size: 0.75rem;
                    opacity: 0.7;
                }
            </style>
            <footer class="osoul-footer">
                <div class="content">
                    <span>&copy; 2026 <strong>Osoul Tech</strong> &mdash; Developed by <strong>Fatma Youssef Ahmed</strong></span>
                    <span class="subtext">Smart Workforce Management System</span>
                </div>
            </footer>
        `;
    }
}
customElements.define('global-footer', GlobalFooter);
