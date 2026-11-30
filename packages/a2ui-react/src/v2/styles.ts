/** The renderer stylesheet. Colors come only from @purplestar/tokens theme variables. */
export const PURPLESTAR_CSS = `
.ps-a2ui{font-family:var(--ps-font-family-sans,Inter,system-ui,sans-serif);color:var(--ps-theme-text);font-size:var(--ps-theme-font-size,14px)}
.ps-a2ui *{box-sizing:border-box}
.ps2-muted{color:var(--ps-theme-text-muted)}
.ps2-stepper{display:flex;gap:calc(var(--ps-theme-density,8px)*1);align-items:stretch;width:100%}
.ps2-step{position:relative;width:100%;display:flex;align-items:center;gap:10px;min-width:0;background:none;border:0;border-bottom:3px solid var(--ps-theme-border);padding:8px 4px 10px;text-align:left;font:inherit;color:var(--ps-theme-text-muted)}
.ps2-step[data-clickable="true"]{cursor:pointer}
.ps2-step[data-state="done"]{border-bottom-color:var(--ps-theme-text);color:var(--ps-theme-text)}
.ps2-step[data-state="current"]{border-bottom-color:var(--ps-theme-primary);color:var(--ps-theme-text)}
.ps2-step-dot{flex:none;width:22px;height:22px;display:inline-grid;place-items:center;border-radius:50%;border:2px solid var(--ps-theme-border);font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}
.ps2-step[data-state="done"] .ps2-step-dot{background:var(--ps-theme-text);border-color:var(--ps-theme-text);color:var(--ps-theme-surface)}
.ps2-step[data-state="current"] .ps2-step-dot{border-color:var(--ps-theme-primary);box-shadow:inset 0 0 0 3px var(--ps-theme-surface),inset 0 0 0 12px var(--ps-theme-primary);color:transparent}
.ps2-step-text{display:flex;flex-direction:column;min-width:0}
.ps2-step-label{font-size:1.15em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ps2-step[data-state="current"] .ps2-step-label{font-weight:600}
.ps2-step-num{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ps2-step-desc{font-size:.8em;color:var(--ps-theme-text-muted)}
.ps2-choice{display:flex;flex-direction:column;gap:calc(var(--ps-theme-density,8px)*1)}
.ps2-choice-label{font-weight:600}
.ps2-choice-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:calc(var(--ps-theme-density,8px)*1)}
.ps2-choice-opt{position:relative;text-align:left;font:inherit;color:inherit;cursor:pointer;background:var(--ps-theme-surface);border:1.5px solid var(--ps-theme-border);border-radius:var(--ps-theme-radius,8px);padding:calc(var(--ps-theme-density,8px)*1.5);display:flex;flex-direction:column;gap:4px;transition:border-color .15s,box-shadow .15s}
.ps2-choice-opt:hover{border-color:var(--ps-theme-primary)}
.ps2-choice-opt[aria-checked="true"]{border-color:var(--ps-theme-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--ps-theme-primary) 18%,transparent)}
.ps2-choice-opt:disabled{opacity:.5;cursor:not-allowed}
.ps2-choice-opt:focus-visible,.ps2-step:focus-visible,.ps2-table tr:focus-visible{outline:2px solid var(--ps-theme-primary-strong);outline-offset:2px}
.ps2-choice-title{font-weight:600;display:flex;justify-content:space-between;gap:8px;align-items:center}
.ps2-badge{font-size:.72em;font-weight:600;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--ps-theme-accent) 16%,transparent);color:var(--ps-theme-accent);white-space:nowrap}
.ps2-check{width:16px;height:16px;flex:none;border:1.5px solid var(--ps-theme-border);display:inline-grid;place-items:center}
.ps2-check[data-mode="single"]{border-radius:999px}.ps2-check[data-mode="multiple"]{border-radius:4px}
[aria-checked="true"] .ps2-check{border-color:var(--ps-theme-primary);background:var(--ps-theme-primary)}
[aria-checked="true"] .ps2-check::after{content:"";width:6px;height:6px;border-radius:999px;background:var(--ps-theme-on-primary)}
.ps2-table-wrap{overflow-x:auto;border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-radius,8px);background:var(--ps-theme-surface)}
.ps2-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.ps2-table th{text-align:left;font-size:.78em;text-transform:uppercase;letter-spacing:.04em;color:var(--ps-theme-text-muted);font-weight:600;padding:calc(var(--ps-theme-density,8px)*1) calc(var(--ps-theme-density,8px)*1.5);border-bottom:1px solid var(--ps-theme-border);background:var(--ps-theme-surface-muted)}
.ps2-table td{padding:calc(var(--ps-theme-density,8px)*1.25) calc(var(--ps-theme-density,8px)*1.5);border-bottom:1px solid var(--ps-theme-border)}
.ps2-table tr:last-child td{border-bottom:0}
.ps2-table [data-align="end"]{text-align:right}
.ps2-table tbody tr[data-selectable="true"]{cursor:pointer}
.ps2-table tbody tr[data-selectable="true"]:hover{background:color-mix(in srgb,var(--ps-theme-primary) 6%,transparent)}
.ps2-table tbody tr[aria-selected="true"]{background:color-mix(in srgb,var(--ps-theme-primary) 12%,transparent);box-shadow:inset 3px 0 0 var(--ps-theme-primary)}
.ps2-price{border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-radius,8px);background:var(--ps-theme-surface);padding:calc(var(--ps-theme-density,8px)*2);display:flex;flex-direction:column;gap:calc(var(--ps-theme-density,8px)*1);font-variant-numeric:tabular-nums}
.ps2-price-title{font-weight:600}
.ps2-price-line{display:flex;justify-content:space-between;gap:12px}
.ps2-price-line[data-kind="discount"] .ps2-amt{color:var(--ps-theme-accent)}
.ps2-price-total{display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid var(--ps-theme-border);padding-top:calc(var(--ps-theme-density,8px)*1);margin-top:4px}
.ps2-price-total strong{font-size:1.6em;color:var(--ps-theme-text)}
.ps2-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:calc(var(--ps-theme-density,8px)*1)}
.ps2-stat{border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-radius,8px);background:var(--ps-theme-surface);padding:calc(var(--ps-theme-density,8px)*1.5);display:flex;flex-direction:column;gap:2px}
.ps2-stat-value{font-size:1.5em;font-weight:700;font-variant-numeric:tabular-nums}
.ps2-stat-label{font-size:.8em;color:var(--ps-theme-text-muted)}
.ps2-delta{font-size:.78em;font-weight:600}
.ps2-delta[data-trend="up"]{color:var(--ps-theme-accent)}.ps2-delta[data-trend="down"]{color:var(--ps-theme-danger)}.ps2-delta[data-trend="flat"]{color:var(--ps-theme-text-muted)}
.ps2-unknown{border:1.5px dashed var(--ps-theme-border);border-radius:var(--ps-theme-radius,8px);padding:calc(var(--ps-theme-density,8px)*1.5);color:var(--ps-theme-text-muted);font-size:.85em;display:flex;flex-direction:column;gap:2px}
.ps2-unknown strong{color:var(--ps-theme-text)}
.ps2-surface-error{border:1px solid var(--ps-theme-danger);border-radius:var(--ps-theme-radius,8px);padding:12px;color:var(--ps-theme-danger);font-size:.85em}
.ps2-label,.ps2-choice-label{font-weight:600;font-size:.92em}
.ps2-tag{font-size:.75em;font-weight:600;padding:1px 6px;border-radius:var(--ps-theme-corner-chip);border:1px solid var(--ps-theme-border);color:var(--ps-theme-text-muted);white-space:nowrap}
.ps2-iconbtn{display:inline-grid;place-items:center;width:28px;height:28px;border:0;border-radius:var(--ps-theme-corner-button);background:transparent;color:var(--ps-theme-text-muted);cursor:pointer;font:inherit}
.ps2-iconbtn:hover{background:var(--ps-theme-color-surface-alt);color:var(--ps-theme-text)}
.ps2-chev{display:inline-block;width:7px;height:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg) translateY(-2px);transition:transform .15s}
.ps2-chev[data-open="true"]{transform:rotate(-135deg) translate(-2px,0)}
.ps-a2ui :is(.ps2-btn,.ps2-chip,.ps2-iconbtn,.ps2-pill,.ps2-crumbs button,.ps2-menu button,.ps2-pcard-add,.ps2-dt-group button,.ps2-select,.ps2-field input,.ps2-numin input,.ps2-range,.ps2-cbx input):focus-visible{outline:var(--ps-theme-focus-width) solid var(--ps-theme-focus-ring);outline-offset:var(--ps-theme-focus-offset)}
.ps2-grid{display:grid;grid-template-columns:var(--ps-grid-cols,1fr);gap:calc(var(--ps-theme-density)*2);align-items:start;width:100%}
.ps2-grid[data-gap="sm"]{gap:var(--ps-theme-density)}.ps2-grid[data-gap="lg"]{gap:calc(var(--ps-theme-density)*3)}
.ps2-grid-cell{min-width:0}
@media (max-width:640px){.ps2-grid{grid-template-columns:1fr}}
.ps2-panel{border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-corner-card);background:var(--ps-theme-surface);box-shadow:var(--ps-theme-shadow-card);padding:calc(var(--ps-theme-density)*2);display:flex;flex-direction:column;gap:calc(var(--ps-theme-density)*1.5)}
.ps2-panel[data-tone="muted"]{background:var(--ps-theme-color-surface-alt)}
.ps2-panel-head{display:flex;align-items:center;justify-content:space-between;gap:var(--ps-theme-density)}
.ps2-panel-head h3{margin:0;font-family:var(--ps-theme-type-family-display);font-size:1.1em;font-weight:var(--ps-theme-type-display-weight)}
.ps2-panel-body{display:flex;flex-direction:column;gap:calc(var(--ps-theme-density)*1.5)}
.ps2-crumbs ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px;font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted)}
.ps2-crumbs li{display:flex;align-items:center;gap:6px}
.ps2-crumbs li+li::before{content:"/";color:var(--ps-theme-color-border-strong)}
.ps2-crumbs button{border:0;background:none;padding:0;font:inherit;color:var(--ps-theme-action-bg);cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.ps2-crumbs [aria-current="page"]{color:var(--ps-theme-text);font-weight:600}
.ps2-btn{display:inline-flex;align-items:center;gap:8px;min-height:var(--ps-theme-sizing-control-height);padding:0 calc(var(--ps-theme-density)*2);border-radius:var(--ps-theme-corner-button);border:1px solid var(--ps-theme-secondary-border);background:var(--ps-theme-secondary-bg);color:var(--ps-theme-secondary-fg);font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}
.ps2-btn:hover:not(:disabled){background:var(--ps-theme-secondary-hover-bg)}
.ps2-btn[data-variant="primary"]{background:var(--ps-theme-action-bg);border-color:var(--ps-theme-action-bg);color:var(--ps-theme-action-fg)}
.ps2-btn[data-variant="primary"]:hover:not(:disabled){background:var(--ps-theme-action-bg-hover)}
.ps2-btn[data-variant="ghost"]{background:transparent;border-color:transparent;color:var(--ps-theme-action-bg)}
.ps2-btn:disabled{opacity:.5;cursor:not-allowed}
.ps2-btn .ps2-chev{margin-left:2px}
.ps2-count{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--ps-theme-action-bg);color:var(--ps-theme-action-fg);font-size:.75em}
.ps2-bar{display:flex;justify-content:space-between;align-items:center;gap:var(--ps-theme-density);flex-wrap:wrap;border-top:1px solid var(--ps-theme-border);padding-top:calc(var(--ps-theme-density)*1.5)}
.ps2-bar-side{display:flex;gap:var(--ps-theme-density);flex-wrap:wrap}
.ps2-bar-item{position:relative}
.ps2-menu{position:absolute;right:0;bottom:calc(100% + 4px);z-index:5;list-style:none;margin:0;padding:4px;min-width:180px;background:var(--ps-theme-surface);border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-corner-card);box-shadow:var(--ps-theme-shadow-pop)}
.ps2-menu button{display:block;width:100%;text-align:left;border:0;background:none;padding:8px 10px;font:inherit;color:var(--ps-theme-text);border-radius:var(--ps-theme-corner-button);cursor:pointer}
.ps2-menu button:hover{background:var(--ps-theme-color-surface-alt)}
.ps2-pill{display:inline-flex;align-items:center;font:inherit;font-size:.78em;font-weight:600;padding:2px 10px;border-radius:var(--ps-theme-corner-chip);border:1px solid currentColor;white-space:nowrap;--ps-pill:var(--ps-theme-text-muted);color:var(--ps-pill);background:color-mix(in srgb,var(--ps-pill) 10%,var(--ps-theme-surface))}
.ps2-pill[data-tone="warning"]{--ps-pill:var(--ps-theme-status-warning)}
.ps2-pill[data-tone="info"]{--ps-pill:var(--ps-theme-accent)}
.ps2-pill[data-tone="positive"]{--ps-pill:var(--ps-theme-status-positive)}
.ps2-pill[data-tone="danger"]{--ps-pill:var(--ps-theme-danger)}
button.ps2-pill{cursor:pointer}
.ps2-specgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:calc(var(--ps-theme-density)*1.5);margin:0}
.ps2-spec{display:flex;flex-direction:column;gap:2px;min-width:0}
.ps2-spec dt{font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted)}
.ps2-spec dd{margin:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ps2-spec-value{font-weight:600;font-variant-numeric:tabular-nums}
.ps2-spec .ps2-spec-note{font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted)}
.ps2-dt-wrap{overflow-x:auto;border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-corner-card);background:var(--ps-theme-surface)}
.ps2-dt{width:100%;border-collapse:separate;border-spacing:0;font-variant-numeric:tabular-nums}
.ps2-dt th{text-align:left;font-size:var(--ps-theme-type-size-small);font-weight:600;color:var(--ps-theme-text-muted);background:var(--ps-theme-color-surface-alt);padding:var(--ps-theme-density) var(--ps-theme-sizing-cell-pad);border-bottom:1px solid var(--ps-theme-border);vertical-align:bottom}
.ps2-dt td{padding:0 var(--ps-theme-sizing-cell-pad);height:var(--ps-theme-sizing-row-height);border-bottom:1px solid var(--ps-theme-border);background:var(--ps-theme-surface)}
.ps2-dt[data-dense="true"] td{height:calc(var(--ps-theme-sizing-row-height)*.8)}
.ps2-dt tr:last-child td{border-bottom:0}
.ps2-dt [data-align="end"]{text-align:right}
.ps2-dt [data-sticky]{position:sticky;z-index:1}
.ps2-dt [data-sticky="last"]{box-shadow:inset -1px 0 0 var(--ps-theme-border)}
.ps2-dt tr[data-kind="sub"] td:first-child{padding-left:calc(var(--ps-theme-sizing-cell-pad) + var(--ps-theme-density)*2)}
.ps2-dt tr[data-kind="sub"] td{color:var(--ps-theme-text-muted)}
.ps2-dt-group td{background:var(--ps-theme-color-surface-alt);padding:0}
.ps2-dt-group button{display:flex;align-items:center;gap:var(--ps-theme-density);width:100%;border:0;background:none;font:inherit;font-weight:600;color:var(--ps-theme-text);padding:var(--ps-theme-density) var(--ps-theme-sizing-cell-pad);cursor:pointer;text-align:left}
.ps2-slider{display:flex;flex-direction:column;gap:4px}
.ps2-slider-row{display:flex;align-items:flex-end;gap:calc(var(--ps-theme-density)*2)}
.ps2-slider-track{position:relative;flex:1;padding-top:28px}
.ps2-slider-bubble{position:absolute;top:0;transform:translateX(-50%);font-size:var(--ps-theme-type-size-small);font-weight:600;padding:1px 6px;border-radius:var(--ps-theme-corner-chip);background:var(--ps-theme-control-accent);color:var(--ps-theme-action-fg);white-space:nowrap;font-variant-numeric:tabular-nums}
.ps2-range{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:999px;margin:0;background:linear-gradient(to right,var(--ps-theme-control-accent) var(--ps-fill,0%),var(--ps-theme-border) var(--ps-fill,0%));cursor:pointer}
.ps2-range::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:999px;background:var(--ps-theme-control-bg);border:2px solid var(--ps-theme-control-accent)}
.ps2-range::-moz-range-thumb{width:16px;height:16px;border-radius:999px;background:var(--ps-theme-control-bg);border:2px solid var(--ps-theme-control-accent)}
.ps2-range:disabled{opacity:.5;cursor:not-allowed}
.ps2-slider-ends{display:flex;justify-content:space-between;font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted);margin-top:4px}
.ps2-numin,.ps2-field-box{display:inline-flex;align-items:center;gap:6px;min-height:var(--ps-theme-sizing-control-height);padding:0 var(--ps-theme-density);border:1px solid var(--ps-theme-control-border);border-radius:var(--ps-theme-radius);background:var(--ps-theme-control-bg)}
.ps2-numin input,.ps2-field-box input{border:0;background:transparent;font:inherit;color:var(--ps-theme-text);min-width:0;width:100%;padding:0}
.ps2-numin input{width:7ch}
.ps2-numin span,.ps2-field-suffix{color:var(--ps-theme-text-muted);font-size:var(--ps-theme-type-size-small)}
.ps2-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.ps2-field-box{display:flex}
.ps2-field-box[data-disabled="true"]{background:var(--ps-theme-color-surface-alt);opacity:.75}
.ps2-cbx-wrap{display:flex;flex-direction:column;gap:4px}
.ps2-check-errors{color:var(--ps-theme-danger);font-size:.85em}
.ps2-cbx{display:inline-flex;align-items:center;gap:var(--ps-theme-density);cursor:pointer}
.ps2-cbx input{width:18px;height:18px;margin:0;accent-color:var(--ps-theme-control-accent);cursor:inherit}
.ps2-cbx[data-disabled="true"]{opacity:.5;cursor:not-allowed}
.ps2-select{min-height:var(--ps-theme-sizing-control-height);padding:0 var(--ps-theme-density);border:1px solid var(--ps-theme-control-border);border-radius:var(--ps-theme-radius);background:var(--ps-theme-control-bg);color:var(--ps-theme-text);font:inherit}
.ps2-select:disabled{opacity:.6}
.ps2-chips{display:flex;flex-wrap:wrap;gap:6px}
.ps2-chip{font:inherit;font-size:.9em;padding:4px 12px;border-radius:var(--ps-theme-corner-chip);border:1px solid var(--ps-theme-control-border);background:var(--ps-theme-control-bg);color:var(--ps-theme-text);cursor:pointer}
.ps2-chip[aria-checked="true"]{background:var(--ps-theme-status-highlight);border-color:var(--ps-theme-control-accent);font-weight:600}
.ps2-chip:disabled{opacity:.5;cursor:not-allowed}
.ps2-table-pick{width:36px}
.ps2-price-line[data-tone="strong"]{font-weight:700}.ps2-price-line[data-tone="strong"] .ps2-muted{color:var(--ps-theme-text)}
.ps2-price-line[data-tone="muted"]{color:var(--ps-theme-text-muted)}
.ps2-phead{display:flex;flex-direction:column;gap:calc(var(--ps-theme-density)*1.25)}
.ps2-phead-title{display:flex;align-items:center;gap:var(--ps-theme-density);flex-wrap:wrap}
.ps2-phead-name{font-family:var(--ps-theme-type-family-display);font-size:1.25em;font-weight:var(--ps-theme-type-display-weight)}
.ps2-phead-specs{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:var(--ps-theme-density)}
.ps2-phead-specs li{display:flex;flex-direction:column;gap:2px;padding:var(--ps-theme-density);border-radius:var(--ps-theme-corner-card);background:var(--ps-theme-color-surface-alt)}
.ps2-phead-specs span,.ps2-phead-meta span{font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted)}
.ps2-phead-meta{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px calc(var(--ps-theme-density)*2)}
.ps2-pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:calc(var(--ps-theme-density)*1.5)}
.ps2-pgrid[data-layout="list"]{grid-template-columns:1fr}
.ps2-pcard{position:relative;display:flex;flex-direction:column;gap:var(--ps-theme-density);padding:calc(var(--ps-theme-density)*1.5);border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-corner-card);background:var(--ps-theme-surface);box-shadow:var(--ps-theme-shadow-card)}
.ps2-pcard[data-selected="true"]{border-color:var(--ps-theme-control-accent);box-shadow:inset 0 0 0 1px var(--ps-theme-control-accent)}
.ps2-pcard h4{margin:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:1em}
.ps2-pcard-add{position:absolute;top:var(--ps-theme-density);right:var(--ps-theme-density);width:28px;height:28px;border-radius:999px;border:1px solid var(--ps-theme-control-border);background:var(--ps-theme-control-bg);color:var(--ps-theme-text);font:inherit;font-weight:700;cursor:pointer;display:grid;place-items:center}
.ps2-pcard[data-selected="true"] .ps2-pcard-add{background:var(--ps-theme-action-bg);border-color:var(--ps-theme-action-bg);color:var(--ps-theme-action-fg)}
.ps2-pimg{width:calc(100% - 36px);height:auto;max-height:48px}
.ps2-pimg-body{fill:var(--ps-theme-color-surface-alt);stroke:var(--ps-theme-border)}
.ps2-pimg-slot{fill:var(--ps-theme-border)}
.ps2-pimg-ear{fill:var(--ps-theme-color-border-strong)}
.ps2-pcard-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(80px,1fr));gap:6px;margin:0}
.ps2-pcard-stats dt{font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted)}
.ps2-pcard-stats dd{margin:0;font-weight:600}
.ps2-prange-label{display:flex;justify-content:space-between;font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted)}
.ps2-prange-track{position:relative;height:6px;border-radius:999px;background:var(--ps-theme-border);margin-top:4px}
.ps2-prange-track i{position:absolute;top:0;bottom:0;border-radius:999px;background:var(--ps-theme-control-accent)}
.ps2-pcard-price{display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid var(--ps-theme-border);padding-top:var(--ps-theme-density);margin-top:auto}
.ps2-pcard-price span{font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted)}
.ps2-sclist{display:flex;flex-direction:column;gap:var(--ps-theme-density)}
.ps2-sc{border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-corner-card);background:var(--ps-theme-surface);padding:calc(var(--ps-theme-density)*1.5);display:flex;flex-direction:column;gap:var(--ps-theme-density)}
.ps2-sc[data-selected="true"]{border-color:var(--ps-theme-control-accent);box-shadow:inset 3px 0 0 var(--ps-theme-control-accent)}
.ps2-sc-top{display:flex;gap:var(--ps-theme-density);justify-content:space-between;font-size:var(--ps-theme-type-size-small);color:var(--ps-theme-text-muted)}
.ps2-sc-top b{color:var(--ps-theme-text);font-size:1.15em}
.ps2-sc-title{display:flex;align-items:center;gap:6px;font-weight:600}
.ps2-sc-group{border-radius:var(--ps-theme-corner-card)}
.ps2-sc-group[data-tinted="true"]{background:var(--ps-theme-color-surface-alt);padding:var(--ps-theme-density)}
.ps2-sc-gtitle{font-size:var(--ps-theme-type-size-small);font-weight:600;margin-bottom:4px}
.ps2-sc-group ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.ps2-sc-group li{display:grid;grid-template-columns:1fr auto auto;gap:var(--ps-theme-density);font-size:var(--ps-theme-type-size-small);font-variant-numeric:tabular-nums}
.ps2-sc-sku{display:flex;flex-direction:column}.ps2-sc-sku em{font-style:normal;color:var(--ps-theme-text-muted)}
.ps2-dialog{border:1px solid var(--ps-theme-border);border-radius:var(--ps-theme-corner-card);background:var(--ps-theme-surface);color:var(--ps-theme-text);box-shadow:var(--ps-theme-shadow-pop);padding:0;width:min(720px,calc(100vw - 32px));max-height:calc(100vh - 64px)}
.ps2-dialog::backdrop{background:var(--ps-theme-color-scrim)}
.ps2-dialog header{display:flex;align-items:center;justify-content:space-between;gap:var(--ps-theme-density);padding:calc(var(--ps-theme-density)*1.5) calc(var(--ps-theme-density)*2);border-bottom:1px solid var(--ps-theme-border)}
.ps2-dialog h3{margin:0;font-family:var(--ps-theme-type-family-display);font-size:1.15em}
.ps2-dialog-body{padding:calc(var(--ps-theme-density)*2);display:flex;flex-direction:column;gap:calc(var(--ps-theme-density)*1.5);overflow:auto}
`;

let injected = false;
/** Injects the component stylesheet once per document. Safe to call during SSR. */
export function injectPurpleStarStyles(): void {
  if (injected || typeof document === "undefined") return;
  injected = true;
  const el = document.createElement("style");
  el.setAttribute("data-purplestar-a2ui", "");
  el.textContent = PURPLESTAR_CSS;
  document.head.appendChild(el);
}
