/** The renderer stylesheet. Colors come only from @everpure/tokens theme variables. */
export const EVERPURE_CSS = `
.ep-a2ui{font-family:var(--ep-font-family-sans,Inter,system-ui,sans-serif);color:var(--ep-theme-text);font-size:var(--ep-theme-font-size,14px)}
.ep-a2ui *{box-sizing:border-box}
.ep2-muted{color:var(--ep-theme-text-muted)}
.ep2-stepper{display:flex;gap:calc(var(--ep-theme-density,8px)*1);align-items:stretch;width:100%}
.ep2-step{position:relative;width:100%;display:flex;align-items:center;gap:10px;min-width:0;background:none;border:0;border-bottom:3px solid var(--ep-theme-border);padding:8px 4px 10px;text-align:left;font:inherit;color:var(--ep-theme-text-muted)}
.ep2-step[data-clickable="true"]{cursor:pointer}
.ep2-step[data-state="done"]{border-bottom-color:var(--ep-theme-text);color:var(--ep-theme-text)}
.ep2-step[data-state="current"]{border-bottom-color:var(--ep-theme-primary);color:var(--ep-theme-text)}
.ep2-step-dot{flex:none;width:22px;height:22px;display:inline-grid;place-items:center;border-radius:50%;border:2px solid var(--ep-theme-border);font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}
.ep2-step[data-state="done"] .ep2-step-dot{background:var(--ep-theme-text);border-color:var(--ep-theme-text);color:var(--ep-theme-surface)}
.ep2-step[data-state="current"] .ep2-step-dot{border-color:var(--ep-theme-primary);box-shadow:inset 0 0 0 3px var(--ep-theme-surface),inset 0 0 0 12px var(--ep-theme-primary);color:transparent}
.ep2-step-text{display:flex;flex-direction:column;min-width:0}
.ep2-step-label{font-size:1.15em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ep2-step[data-state="current"] .ep2-step-label{font-weight:600}
.ep2-step-num{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ep2-step-desc{font-size:.8em;color:var(--ep-theme-text-muted)}
.ep2-choice{display:flex;flex-direction:column;gap:calc(var(--ep-theme-density,8px)*1)}
.ep2-choice-label{font-weight:600}
.ep2-choice-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:calc(var(--ep-theme-density,8px)*1)}
.ep2-choice-opt{position:relative;text-align:left;font:inherit;color:inherit;cursor:pointer;background:var(--ep-theme-surface);border:1.5px solid var(--ep-theme-border);border-radius:var(--ep-theme-radius,8px);padding:calc(var(--ep-theme-density,8px)*1.5);display:flex;flex-direction:column;gap:4px;transition:border-color .15s,box-shadow .15s}
.ep2-choice-opt:hover{border-color:var(--ep-theme-primary)}
.ep2-choice-opt[aria-checked="true"]{border-color:var(--ep-theme-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--ep-theme-primary) 18%,transparent)}
.ep2-choice-opt:disabled{opacity:.5;cursor:not-allowed}
.ep2-choice-opt:focus-visible,.ep2-step:focus-visible,.ep2-table tr:focus-visible{outline:2px solid var(--ep-theme-primary-strong);outline-offset:2px}
.ep2-choice-title{font-weight:600;display:flex;justify-content:space-between;gap:8px;align-items:center}
.ep2-badge{font-size:.72em;font-weight:600;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--ep-theme-accent) 16%,transparent);color:var(--ep-theme-accent);white-space:nowrap}
.ep2-check{width:16px;height:16px;flex:none;border:1.5px solid var(--ep-theme-border);display:inline-grid;place-items:center}
.ep2-check[data-mode="single"]{border-radius:999px}.ep2-check[data-mode="multiple"]{border-radius:4px}
[aria-checked="true"] .ep2-check{border-color:var(--ep-theme-primary);background:var(--ep-theme-primary)}
[aria-checked="true"] .ep2-check::after{content:"";width:6px;height:6px;border-radius:999px;background:var(--ep-theme-on-primary)}
.ep2-table-wrap{overflow-x:auto;border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-radius,8px);background:var(--ep-theme-surface)}
.ep2-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.ep2-table th{text-align:left;font-size:.78em;text-transform:uppercase;letter-spacing:.04em;color:var(--ep-theme-text-muted);font-weight:600;padding:calc(var(--ep-theme-density,8px)*1) calc(var(--ep-theme-density,8px)*1.5);border-bottom:1px solid var(--ep-theme-border);background:var(--ep-theme-surface-muted)}
.ep2-table td{padding:calc(var(--ep-theme-density,8px)*1.25) calc(var(--ep-theme-density,8px)*1.5);border-bottom:1px solid var(--ep-theme-border)}
.ep2-table tr:last-child td{border-bottom:0}
.ep2-table [data-align="end"]{text-align:right}
.ep2-table tbody tr[data-selectable="true"]{cursor:pointer}
.ep2-table tbody tr[data-selectable="true"]:hover{background:color-mix(in srgb,var(--ep-theme-primary) 6%,transparent)}
.ep2-table tbody tr[aria-selected="true"]{background:color-mix(in srgb,var(--ep-theme-primary) 12%,transparent);box-shadow:inset 3px 0 0 var(--ep-theme-primary)}
.ep2-price{border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-radius,8px);background:var(--ep-theme-surface);padding:calc(var(--ep-theme-density,8px)*2);display:flex;flex-direction:column;gap:calc(var(--ep-theme-density,8px)*1);font-variant-numeric:tabular-nums}
.ep2-price-title{font-weight:600}
.ep2-price-line{display:flex;justify-content:space-between;gap:12px}
.ep2-price-line[data-kind="discount"] .ep2-amt{color:var(--ep-theme-accent)}
.ep2-price-total{display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid var(--ep-theme-border);padding-top:calc(var(--ep-theme-density,8px)*1);margin-top:4px}
.ep2-price-total strong{font-size:1.6em;color:var(--ep-theme-text)}
.ep2-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:calc(var(--ep-theme-density,8px)*1)}
.ep2-stat{border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-radius,8px);background:var(--ep-theme-surface);padding:calc(var(--ep-theme-density,8px)*1.5);display:flex;flex-direction:column;gap:2px}
.ep2-stat-value{font-size:1.5em;font-weight:700;font-variant-numeric:tabular-nums}
.ep2-stat-label{font-size:.8em;color:var(--ep-theme-text-muted)}
.ep2-delta{font-size:.78em;font-weight:600}
.ep2-delta[data-trend="up"]{color:var(--ep-theme-accent)}.ep2-delta[data-trend="down"]{color:var(--ep-theme-danger)}.ep2-delta[data-trend="flat"]{color:var(--ep-theme-text-muted)}
.ep2-unknown{border:1.5px dashed var(--ep-theme-border);border-radius:var(--ep-theme-radius,8px);padding:calc(var(--ep-theme-density,8px)*1.5);color:var(--ep-theme-text-muted);font-size:.85em;display:flex;flex-direction:column;gap:2px}
.ep2-unknown strong{color:var(--ep-theme-text)}
.ep2-surface-error{border:1px solid var(--ep-theme-danger);border-radius:var(--ep-theme-radius,8px);padding:12px;color:var(--ep-theme-danger);font-size:.85em}
.ep2-label,.ep2-choice-label{font-weight:600;font-size:.92em}
.ep2-tag{font-size:.75em;font-weight:600;padding:1px 6px;border-radius:var(--ep-theme-corner-chip);border:1px solid var(--ep-theme-border);color:var(--ep-theme-text-muted);white-space:nowrap}
.ep2-iconbtn{display:inline-grid;place-items:center;width:28px;height:28px;border:0;border-radius:var(--ep-theme-corner-button);background:transparent;color:var(--ep-theme-text-muted);cursor:pointer;font:inherit}
.ep2-iconbtn:hover{background:var(--ep-theme-color-surface-alt);color:var(--ep-theme-text)}
.ep2-chev{display:inline-block;width:7px;height:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg) translateY(-2px);transition:transform .15s}
.ep2-chev[data-open="true"]{transform:rotate(-135deg) translate(-2px,0)}
.ep-a2ui :is(.ep2-btn,.ep2-chip,.ep2-iconbtn,.ep2-pill,.ep2-crumbs button,.ep2-menu button,.ep2-pcard-add,.ep2-dt-group button,.ep2-select,.ep2-field input,.ep2-numin input,.ep2-range,.ep2-cbx input):focus-visible{outline:var(--ep-theme-focus-width) solid var(--ep-theme-focus-ring);outline-offset:var(--ep-theme-focus-offset)}
.ep2-grid{display:grid;grid-template-columns:var(--ep-grid-cols,1fr);gap:calc(var(--ep-theme-density)*2);align-items:start;width:100%}
.ep2-grid[data-gap="sm"]{gap:var(--ep-theme-density)}.ep2-grid[data-gap="lg"]{gap:calc(var(--ep-theme-density)*3)}
.ep2-grid-cell{min-width:0}
@media (max-width:640px){.ep2-grid{grid-template-columns:1fr}}
.ep2-panel{border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-corner-card);background:var(--ep-theme-surface);box-shadow:var(--ep-theme-shadow-card);padding:calc(var(--ep-theme-density)*2);display:flex;flex-direction:column;gap:calc(var(--ep-theme-density)*1.5)}
.ep2-panel[data-tone="muted"]{background:var(--ep-theme-color-surface-alt)}
.ep2-panel-head{display:flex;align-items:center;justify-content:space-between;gap:var(--ep-theme-density)}
.ep2-panel-head h3{margin:0;font-family:var(--ep-theme-type-family-display);font-size:1.1em;font-weight:var(--ep-theme-type-display-weight)}
.ep2-panel-body{display:flex;flex-direction:column;gap:calc(var(--ep-theme-density)*1.5)}
.ep2-crumbs ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px;font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted)}
.ep2-crumbs li{display:flex;align-items:center;gap:6px}
.ep2-crumbs li+li::before{content:"/";color:var(--ep-theme-color-border-strong)}
.ep2-crumbs button{border:0;background:none;padding:0;font:inherit;color:var(--ep-theme-action-bg);cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.ep2-crumbs [aria-current="page"]{color:var(--ep-theme-text);font-weight:600}
.ep2-btn{display:inline-flex;align-items:center;gap:8px;min-height:var(--ep-theme-sizing-control-height);padding:0 calc(var(--ep-theme-density)*2);border-radius:var(--ep-theme-corner-button);border:1px solid var(--ep-theme-secondary-border);background:var(--ep-theme-secondary-bg);color:var(--ep-theme-secondary-fg);font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}
.ep2-btn:hover:not(:disabled){background:var(--ep-theme-secondary-hover-bg)}
.ep2-btn[data-variant="primary"]{background:var(--ep-theme-action-bg);border-color:var(--ep-theme-action-bg);color:var(--ep-theme-action-fg)}
.ep2-btn[data-variant="primary"]:hover:not(:disabled){background:var(--ep-theme-action-bg-hover)}
.ep2-btn[data-variant="ghost"]{background:transparent;border-color:transparent;color:var(--ep-theme-action-bg)}
.ep2-btn:disabled{opacity:.5;cursor:not-allowed}
.ep2-btn .ep2-chev{margin-left:2px}
.ep2-count{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--ep-theme-action-bg);color:var(--ep-theme-action-fg);font-size:.75em}
.ep2-bar{display:flex;justify-content:space-between;align-items:center;gap:var(--ep-theme-density);flex-wrap:wrap;border-top:1px solid var(--ep-theme-border);padding-top:calc(var(--ep-theme-density)*1.5)}
.ep2-bar-side{display:flex;gap:var(--ep-theme-density);flex-wrap:wrap}
.ep2-bar-item{position:relative}
.ep2-menu{position:absolute;right:0;bottom:calc(100% + 4px);z-index:5;list-style:none;margin:0;padding:4px;min-width:180px;background:var(--ep-theme-surface);border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-corner-card);box-shadow:var(--ep-theme-shadow-pop)}
.ep2-menu button{display:block;width:100%;text-align:left;border:0;background:none;padding:8px 10px;font:inherit;color:var(--ep-theme-text);border-radius:var(--ep-theme-corner-button);cursor:pointer}
.ep2-menu button:hover{background:var(--ep-theme-color-surface-alt)}
.ep2-pill{display:inline-flex;align-items:center;font:inherit;font-size:.78em;font-weight:600;padding:2px 10px;border-radius:var(--ep-theme-corner-chip);border:1px solid currentColor;white-space:nowrap;--ep-pill:var(--ep-theme-text-muted);color:var(--ep-pill);background:color-mix(in srgb,var(--ep-pill) 10%,var(--ep-theme-surface))}
.ep2-pill[data-tone="warning"]{--ep-pill:var(--ep-theme-status-warning)}
.ep2-pill[data-tone="info"]{--ep-pill:var(--ep-theme-accent)}
.ep2-pill[data-tone="positive"]{--ep-pill:var(--ep-theme-status-positive)}
.ep2-pill[data-tone="danger"]{--ep-pill:var(--ep-theme-danger)}
button.ep2-pill{cursor:pointer}
.ep2-specgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:calc(var(--ep-theme-density)*1.5);margin:0}
.ep2-spec{display:flex;flex-direction:column;gap:2px;min-width:0}
.ep2-spec dt{font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted)}
.ep2-spec dd{margin:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ep2-spec-value{font-weight:600;font-variant-numeric:tabular-nums}
.ep2-spec .ep2-spec-note{font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted)}
.ep2-dt-wrap{overflow-x:auto;border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-corner-card);background:var(--ep-theme-surface)}
.ep2-dt{width:100%;border-collapse:separate;border-spacing:0;font-variant-numeric:tabular-nums}
.ep2-dt th{text-align:left;font-size:var(--ep-theme-type-size-small);font-weight:600;color:var(--ep-theme-text-muted);background:var(--ep-theme-color-surface-alt);padding:var(--ep-theme-density) var(--ep-theme-sizing-cell-pad);border-bottom:1px solid var(--ep-theme-border);vertical-align:bottom}
.ep2-dt td{padding:0 var(--ep-theme-sizing-cell-pad);height:var(--ep-theme-sizing-row-height);border-bottom:1px solid var(--ep-theme-border);background:var(--ep-theme-surface)}
.ep2-dt[data-dense="true"] td{height:calc(var(--ep-theme-sizing-row-height)*.8)}
.ep2-dt tr:last-child td{border-bottom:0}
.ep2-dt [data-align="end"]{text-align:right}
.ep2-dt [data-sticky]{position:sticky;z-index:1}
.ep2-dt [data-sticky="last"]{box-shadow:inset -1px 0 0 var(--ep-theme-border)}
.ep2-dt tr[data-kind="sub"] td:first-child{padding-left:calc(var(--ep-theme-sizing-cell-pad) + var(--ep-theme-density)*2)}
.ep2-dt tr[data-kind="sub"] td{color:var(--ep-theme-text-muted)}
.ep2-dt-group td{background:var(--ep-theme-color-surface-alt);padding:0}
.ep2-dt-group button{display:flex;align-items:center;gap:var(--ep-theme-density);width:100%;border:0;background:none;font:inherit;font-weight:600;color:var(--ep-theme-text);padding:var(--ep-theme-density) var(--ep-theme-sizing-cell-pad);cursor:pointer;text-align:left}
.ep2-slider{display:flex;flex-direction:column;gap:4px}
.ep2-slider-row{display:flex;align-items:flex-end;gap:calc(var(--ep-theme-density)*2)}
.ep2-slider-track{position:relative;flex:1;padding-top:28px}
.ep2-slider-bubble{position:absolute;top:0;transform:translateX(-50%);font-size:var(--ep-theme-type-size-small);font-weight:600;padding:1px 6px;border-radius:var(--ep-theme-corner-chip);background:var(--ep-theme-control-accent);color:var(--ep-theme-action-fg);white-space:nowrap;font-variant-numeric:tabular-nums}
.ep2-range{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:999px;margin:0;background:linear-gradient(to right,var(--ep-theme-control-accent) var(--ep-fill,0%),var(--ep-theme-border) var(--ep-fill,0%));cursor:pointer}
.ep2-range::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:999px;background:var(--ep-theme-control-bg);border:2px solid var(--ep-theme-control-accent)}
.ep2-range::-moz-range-thumb{width:16px;height:16px;border-radius:999px;background:var(--ep-theme-control-bg);border:2px solid var(--ep-theme-control-accent)}
.ep2-range:disabled{opacity:.5;cursor:not-allowed}
.ep2-slider-ends{display:flex;justify-content:space-between;font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted);margin-top:4px}
.ep2-numin,.ep2-field-box{display:inline-flex;align-items:center;gap:6px;min-height:var(--ep-theme-sizing-control-height);padding:0 var(--ep-theme-density);border:1px solid var(--ep-theme-control-border);border-radius:var(--ep-theme-radius);background:var(--ep-theme-control-bg)}
.ep2-numin input,.ep2-field-box input{border:0;background:transparent;font:inherit;color:var(--ep-theme-text);min-width:0;width:100%;padding:0}
.ep2-numin input{width:7ch}
.ep2-numin span,.ep2-field-suffix{color:var(--ep-theme-text-muted);font-size:var(--ep-theme-type-size-small)}
.ep2-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.ep2-field-box{display:flex}
.ep2-field-box[data-disabled="true"]{background:var(--ep-theme-color-surface-alt);opacity:.75}
.ep2-cbx-wrap{display:flex;flex-direction:column;gap:4px}
.ep2-check-errors{color:var(--ep-theme-danger);font-size:.85em}
.ep2-cbx{display:inline-flex;align-items:center;gap:var(--ep-theme-density);cursor:pointer}
.ep2-cbx input{width:18px;height:18px;margin:0;accent-color:var(--ep-theme-control-accent);cursor:inherit}
.ep2-cbx[data-disabled="true"]{opacity:.5;cursor:not-allowed}
.ep2-select{min-height:var(--ep-theme-sizing-control-height);padding:0 var(--ep-theme-density);border:1px solid var(--ep-theme-control-border);border-radius:var(--ep-theme-radius);background:var(--ep-theme-control-bg);color:var(--ep-theme-text);font:inherit}
.ep2-select:disabled{opacity:.6}
.ep2-chips{display:flex;flex-wrap:wrap;gap:6px}
.ep2-chip{font:inherit;font-size:.9em;padding:4px 12px;border-radius:var(--ep-theme-corner-chip);border:1px solid var(--ep-theme-control-border);background:var(--ep-theme-control-bg);color:var(--ep-theme-text);cursor:pointer}
.ep2-chip[aria-checked="true"]{background:var(--ep-theme-status-highlight);border-color:var(--ep-theme-control-accent);font-weight:600}
.ep2-chip:disabled{opacity:.5;cursor:not-allowed}
.ep2-table-pick{width:36px}
.ep2-price-line[data-tone="strong"]{font-weight:700}.ep2-price-line[data-tone="strong"] .ep2-muted{color:var(--ep-theme-text)}
.ep2-price-line[data-tone="muted"]{color:var(--ep-theme-text-muted)}
.ep2-phead{display:flex;flex-direction:column;gap:calc(var(--ep-theme-density)*1.25)}
.ep2-phead-title{display:flex;align-items:center;gap:var(--ep-theme-density);flex-wrap:wrap}
.ep2-phead-name{font-family:var(--ep-theme-type-family-display);font-size:1.25em;font-weight:var(--ep-theme-type-display-weight)}
.ep2-phead-specs{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:var(--ep-theme-density)}
.ep2-phead-specs li{display:flex;flex-direction:column;gap:2px;padding:var(--ep-theme-density);border-radius:var(--ep-theme-corner-card);background:var(--ep-theme-color-surface-alt)}
.ep2-phead-specs span,.ep2-phead-meta span{font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted)}
.ep2-phead-meta{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px calc(var(--ep-theme-density)*2)}
.ep2-pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:calc(var(--ep-theme-density)*1.5)}
.ep2-pgrid[data-layout="list"]{grid-template-columns:1fr}
.ep2-pcard{position:relative;display:flex;flex-direction:column;gap:var(--ep-theme-density);padding:calc(var(--ep-theme-density)*1.5);border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-corner-card);background:var(--ep-theme-surface);box-shadow:var(--ep-theme-shadow-card)}
.ep2-pcard[data-selected="true"]{border-color:var(--ep-theme-control-accent);box-shadow:inset 0 0 0 1px var(--ep-theme-control-accent)}
.ep2-pcard h4{margin:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:1em}
.ep2-pcard-add{position:absolute;top:var(--ep-theme-density);right:var(--ep-theme-density);width:28px;height:28px;border-radius:999px;border:1px solid var(--ep-theme-control-border);background:var(--ep-theme-control-bg);color:var(--ep-theme-text);font:inherit;font-weight:700;cursor:pointer;display:grid;place-items:center}
.ep2-pcard[data-selected="true"] .ep2-pcard-add{background:var(--ep-theme-action-bg);border-color:var(--ep-theme-action-bg);color:var(--ep-theme-action-fg)}
.ep2-pimg{width:calc(100% - 36px);height:auto;max-height:48px}
.ep2-pimg-body{fill:var(--ep-theme-color-surface-alt);stroke:var(--ep-theme-border)}
.ep2-pimg-slot{fill:var(--ep-theme-border)}
.ep2-pimg-ear{fill:var(--ep-theme-color-border-strong)}
.ep2-pcard-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(80px,1fr));gap:6px;margin:0}
.ep2-pcard-stats dt{font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted)}
.ep2-pcard-stats dd{margin:0;font-weight:600}
.ep2-prange-label{display:flex;justify-content:space-between;font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted)}
.ep2-prange-track{position:relative;height:6px;border-radius:999px;background:var(--ep-theme-border);margin-top:4px}
.ep2-prange-track i{position:absolute;top:0;bottom:0;border-radius:999px;background:var(--ep-theme-control-accent)}
.ep2-pcard-price{display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid var(--ep-theme-border);padding-top:var(--ep-theme-density);margin-top:auto}
.ep2-pcard-price span{font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted)}
.ep2-sclist{display:flex;flex-direction:column;gap:var(--ep-theme-density)}
.ep2-sc{border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-corner-card);background:var(--ep-theme-surface);padding:calc(var(--ep-theme-density)*1.5);display:flex;flex-direction:column;gap:var(--ep-theme-density)}
.ep2-sc[data-selected="true"]{border-color:var(--ep-theme-control-accent);box-shadow:inset 3px 0 0 var(--ep-theme-control-accent)}
.ep2-sc-top{display:flex;gap:var(--ep-theme-density);justify-content:space-between;font-size:var(--ep-theme-type-size-small);color:var(--ep-theme-text-muted)}
.ep2-sc-top b{color:var(--ep-theme-text);font-size:1.15em}
.ep2-sc-title{display:flex;align-items:center;gap:6px;font-weight:600}
.ep2-sc-group{border-radius:var(--ep-theme-corner-card)}
.ep2-sc-group[data-tinted="true"]{background:var(--ep-theme-color-surface-alt);padding:var(--ep-theme-density)}
.ep2-sc-gtitle{font-size:var(--ep-theme-type-size-small);font-weight:600;margin-bottom:4px}
.ep2-sc-group ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.ep2-sc-group li{display:grid;grid-template-columns:1fr auto auto;gap:var(--ep-theme-density);font-size:var(--ep-theme-type-size-small);font-variant-numeric:tabular-nums}
.ep2-sc-sku{display:flex;flex-direction:column}.ep2-sc-sku em{font-style:normal;color:var(--ep-theme-text-muted)}
.ep2-dialog{border:1px solid var(--ep-theme-border);border-radius:var(--ep-theme-corner-card);background:var(--ep-theme-surface);color:var(--ep-theme-text);box-shadow:var(--ep-theme-shadow-pop);padding:0;width:min(720px,calc(100vw - 32px));max-height:calc(100vh - 64px)}
.ep2-dialog::backdrop{background:var(--ep-theme-color-scrim)}
.ep2-dialog header{display:flex;align-items:center;justify-content:space-between;gap:var(--ep-theme-density);padding:calc(var(--ep-theme-density)*1.5) calc(var(--ep-theme-density)*2);border-bottom:1px solid var(--ep-theme-border)}
.ep2-dialog h3{margin:0;font-family:var(--ep-theme-type-family-display);font-size:1.15em}
.ep2-dialog-body{padding:calc(var(--ep-theme-density)*2);display:flex;flex-direction:column;gap:calc(var(--ep-theme-density)*1.5);overflow:auto}
`;

let injected = false;
/** Injects the component stylesheet once per document. Safe to call during SSR. */
export function injectEverpureStyles(): void {
  if (injected || typeof document === "undefined") return;
  injected = true;
  const el = document.createElement("style");
  el.setAttribute("data-everpure-a2ui", "");
  el.textContent = EVERPURE_CSS;
  document.head.appendChild(el);
}
