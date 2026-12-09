"""Broker-independent holdings CSV import. No accounts or credentials."""
import csv
import io
import math
import re
from hashlib import sha256
from datetime import date, timedelta
import pandas as pd
import numpy as np
import streamlit as st
from data import parse_tickers
from risk import validate_prices


def read_holdings(raw, header_row=1):
    if not raw or len(raw) > 5 * 1024 * 1024:
        raise ValueError('Choose a nonempty CSV of at most 5 MB.')
    if not 1 <= header_row <= 50:
        raise ValueError('Header row must be between 1 and 50.')
    try:
        text = raw.decode('utf-16' if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig')
    except UnicodeError as exc:
        raise ValueError('Save the export as UTF-8 CSV and try again.') from exc
    lines = text.splitlines()[header_row - 1:]
    if not lines:
        raise ValueError('There is no table at that header row.')
    try:
        dialect = csv.Sniffer().sniff(lines[0], delimiters=',;\t')
        rows = list(csv.reader(io.StringIO('\n'.join(lines)), dialect, strict=True))
    except csv.Error as exc:
        raise ValueError('Could not read this table. Choose the row containing the column names.') from exc
    headers = [v.strip() for v in rows[0]]
    if not 2 <= len(headers) <= 100 or any(not h for h in headers) or len(set(headers)) != len(headers):
        raise ValueError('The header needs 2–100 nonempty, unique column names.')
    body = [r for r in rows[1:] if any(v.strip() for v in r)]
    if not body or len(body) > 2000:
        raise ValueError('Use 1–2,000 holding rows.')
    if any(len(r) != len(headers) for r in body):
        raise ValueError('Some rows have a different number of columns. Export just the holdings table, without footers.')
    return pd.DataFrame(body, columns=headers)



def detect_header(raw):
    """Suggest a header only; the user can override it."""
    try:
        text = raw.decode('utf-16' if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig')
    except UnicodeError:
        return 1
    for number, line in enumerate(text.splitlines()[:50], 1):
        names = {re.sub(r'[^a-z]', '', field.casefold()) for field in re.split('[,;\t]', line)}
        if names & {'symbol', 'ticker', 'tickersymbol', 'securitysymbol'} and len(names) > 1:
            return number
    return 1

def holdings_table(frame, symbol_column, amount_column, selected, decimal_comma=False):
    if symbol_column == amount_column:
        raise ValueError('Choose different columns for symbols and amounts.')
    if not selected:
        raise ValueError('Include at least one holding.')
    records = []
    sep, thousands = (',', '.') if decimal_comma else ('.', ',')
    pattern = rf'(?:\d+|\d{{1,3}}(?:{re.escape(thousands)}\d{{3}})+)(?:{re.escape(sep)}\d+)?'
    for i in selected:
        symbol = str(frame.iloc[i][symbol_column]).strip().upper()
        if len(parse_tickers(symbol)) != 1:
            raise ValueError(f'Row {i+1}: use exactly one ticker per holding.')
        value = str(frame.iloc[i][amount_column]).strip()
        value = re.sub(r'^[$€£₹]\s*', '', value).removesuffix('%').strip()
        if not re.fullmatch(pattern, value):
            raise ValueError(f'Row {i+1}: amount is missing, negative, or uses a different number format.')
        amount = float(value.replace(thousands, '').replace(sep, '.'))
        if not math.isfinite(amount) or not 0 < amount <= 1e12:
            raise ValueError(f'Row {i+1}: use a positive finite amount up to 1 trillion; exclude cash or empty positions explicitly.')
        records.append((symbol, amount))
    out = pd.DataFrame(records, columns=['Symbol', 'Amount']).groupby('Symbol', sort=False, as_index=False).sum()
    parse_tickers(','.join(out.Symbol))
    if (out.Amount > 1e12).any():
        raise ValueError('A combined position exceeds 1 trillion.')
    return out



def review_edited_holdings(edited, decimal_comma=False):
    """Validate included rows individually; never quietly discard a bad position."""
    required = {"Holding row", "Include", "Symbol", "Amount"}
    if not isinstance(edited, pd.DataFrame) or not required.issubset(edited.columns) or len(edited) > 2000:
        raise ValueError("The editable table has an invalid shape.")
    records, issues, excluded = [], [], 0
    for number, row in enumerate(edited.itertuples(index=False, name=None), 1):
        values = dict(zip(edited.columns, row))
        source_row = values["Holding row"]
        include = values["Include"]
        if not isinstance(include, (bool, np.bool_)):
            issues.append({"Holding row":source_row,"Problem":"Choose whether to include this row."})
            continue
        if not include:
            excluded += 1
            continue
        if not isinstance(values["Symbol"],str) or not values["Symbol"].strip():
            issues.append({"Holding row":source_row,"Problem":"Enter a ticker symbol, or exclude this row."})
            continue
        frame = pd.DataFrame({"Symbol":[values["Symbol"]],"Amount":[values["Amount"]]})
        try:
            parsed = holdings_table(frame,"Symbol","Amount",[0],decimal_comma)
            records.append((parsed.Symbol.iloc[0],float(parsed.Amount.iloc[0])))
        except ValueError as exc:
            message = re.sub(r"^Row 1:\s*", "", str(exc))
            issues.append({"Holding row":source_row,"Problem":message})
    if issues:
        return {"table":None,"issues":issues,"excluded":excluded,"combined":0}
    if not records:
        return {"table":None,"issues":[{"Holding row":"—","Problem":"Include at least one positive holding."}],"excluded":excluded,"combined":0}
    table = pd.DataFrame(records,columns=["Symbol","Amount"]).groupby("Symbol",sort=False,as_index=False).sum()
    try:
        parse_tickers(",".join(table.Symbol))
        if (table.Amount > 1e12).any() or not np.isfinite(table.Amount).all():
            raise ValueError("A combined position exceeds the supported amount.")
    except ValueError as exc:
        return {"table":None,"issues":[{"Holding row":"Combined","Problem":str(exc)}],"excluded":excluded,"combined":0}
    return {"table":table,"issues":[],"excluded":excluded,"combined":len(records)-len(table)}


def cleaned_holdings_csv(table, basis):
    """Only validated tickers and numeric amounts; no original account columns."""
    labels = {"Position value":"Market Value","Shares / units":"Shares","Allocation weight":"Weight"}
    return table.rename(columns={"Amount":labels[basis]}).to_csv(index=False, float_format=lambda v:np.format_float_positional(v,trim="-")).encode("utf-8-sig")


def render_import(fetch, ppy):
    """Render before the main empty-state guard; apply atomically after all checks."""
    with st.expander('Bring your portfolio', expanded=True):
        st.write('Export your holdings as CSV from your broker, tracker, or spreadsheet. Match the columns below; no account connection is needed.')
        st.caption('Holdings imports are separate from daily-price CSVs. CSV only for now; PDFs, screenshots, options, shorts, and transaction histories are not supported. Remove account numbers and personal details before uploading.')
        st.download_button('Download holdings template', 'Symbol,Market Value\nSPY,6000\nIEF,3000\nGLD,1000\n', 'holdings_template.csv', 'text/csv', on_click='ignore')
        entry = st.radio('Bring holdings by', ['Upload a file', 'Paste CSV text'], horizontal=True, key='import_entry')
        upload = st.file_uploader('Holdings export CSV', type=['csv'], key='holdings_upload') if entry == 'Upload a file' else None
        pasted = st.text_area('Paste your holdings CSV', placeholder='Symbol,Market Value\nSPY,6000\nIEF,4000', max_chars=200000, key='holdings_paste') if entry == 'Paste CSV text' else ''
        if upload or pasted.strip():
            try:
                raw = upload.getvalue() if upload else pasted.encode('utf-8')
                fingerprint = sha256(raw).hexdigest()[:16]
                header = st.number_input('Column names are on row', 1, 50, detect_header(raw), key=f'holdings_header_{fingerprint}')
                frame = read_holdings(raw, header)
                st.caption('Preview of the first 20 rows. Only mapped columns and selected rows are used.')
                st.dataframe(frame.head(20), hide_index=True)
                columns = list(frame.columns)
                def guess(names):
                    return next((i for i, c in enumerate(columns) if re.sub(r'[^a-z]', '', c.lower()) in names), 0)
                symbol = st.selectbox('Ticker / symbol column', columns, index=guess({'symbol','ticker','tickersymbol','securitysymbol'}), key=f'symbol_{fingerprint}_{header}')
                amount = st.selectbox('Amount column', columns, index=guess({'marketvalue','currentvalue','value','quantity','shares','weight','allocation'}), key=f'amount_{fingerprint}_{header}')
                amount_hint = re.sub(r"[^a-z]","",amount.lower())
                suggested_basis = 1 if amount_hint in {"shares","quantity","units","numberofshares"} else 2 if amount_hint in {"weight","allocation","percent","percentage","portfolioweight"} else 0
                basis = st.radio('What does that amount mean?', ['Position value', 'Shares / units', 'Allocation weight'], index=suggested_basis, horizontal=True, key=f"import_basis_{fingerprint}_{header}_{amount}")
                st.caption("The amount meaning is suggested from the column name. Check it before applying; it determines how the portfolio is valued.")
                comma = st.selectbox('Number format', ['1,234.56', '1.234,56']) == '1.234,56'
                selected = st.multiselect('Rows to include (exclude totals, cash, and unsupported positions)', list(range(len(frame))), default=list(range(len(frame))), format_func=lambda i: f'{i+1}: {frame.iloc[i][symbol]} · {frame.iloc[i][amount]}', key=f'rows_{fingerprint}_{header}')
                if not selected:
                    raise ValueError("Include at least one row before editing or applying.")
                edit = st.checkbox("Edit symbols and amounts before applying", key=f"edit_import_{fingerprint}_{header}")
                excluded, combined = len(frame)-len(selected), 0
                if edit:
                    st.caption("Correct ticker symbols or amounts here. Uncheck Include for cash, totals, or unsupported rows. Original file contents stay unchanged.")
                    mapping = sha256(repr((fingerprint, header, symbol, amount, selected)).encode()).hexdigest()[:12]
                    version_key = "import_edit_version_"+mapping
                    st.session_state.setdefault(version_key, 0)
                    def reset_edits():
                        st.session_state[version_key] += 1
                    st.button("Reset table edits", key="reset_import_"+mapping, on_click=reset_edits)
                    draft = pd.DataFrame({"Holding row":[i+1 for i in selected], "Include":[True]*len(selected),
                                          "Symbol":[str(frame.iloc[i][symbol]) for i in selected],
                                          "Amount":[str(frame.iloc[i][amount]) for i in selected]})
                    edited = st.data_editor(draft, hide_index=True, num_rows="fixed", disabled=["Holding row"], width="stretch",
                                            key=f"import_editor_{mapping}_{st.session_state[version_key]}",
                                            column_config={"Include":st.column_config.CheckboxColumn(required=True),
                                                           "Symbol":st.column_config.TextColumn(required=True),
                                                           "Amount":st.column_config.TextColumn(required=True)})
                    review = review_edited_holdings(edited, comma)
                    if review["issues"]:
                        st.dataframe(pd.DataFrame(review["issues"]),hide_index=True,width="stretch")
                        raise ValueError("Fix the included rows above, or explicitly exclude them, before applying.")
                    table = review["table"]
                    excluded += review["excluded"]
                    combined = review["combined"]
                else:
                    table = holdings_table(frame, symbol, amount, selected, comma)
                    combined = len(selected)-len(table)
                st.markdown("**Ready to apply**")
                preview = table.assign(Weight=table.Amount/table.Amount.sum()) if basis != "Shares / units" else table
                formats = {"Amount":lambda v:f"{v:.6g}" if 0 < abs(v) < 1e-8 else f"{v:,.8f}".rstrip("0").rstrip(".")}
                if "Weight" in preview:
                    formats["Weight"] = "{:.1%}"
                st.dataframe(preview.style.format(formats), hide_index=True, width="stretch")
                st.caption(f"{len(table)} assets · {excluded} rows excluded · {combined} duplicate rows combined. Amount basis: {basis.lower()}.")
                st.download_button("Download cleaned holdings CSV",cleaned_holdings_csv(table,basis),"cleaned_holdings.csv","text/csv",on_click="ignore")
                st.caption('Repeated symbols are combined. Use the price provider’s exact symbols, including exchange suffixes. Unavailable prices block the import; holdings are never silently dropped.')
                review_signature = sha256((repr(table.to_dict())+basis+str(comma)).encode()).hexdigest()[:12]
                with st.form(f"apply_import_{fingerprint}_{review_signature}"):
                    start = st.date_input('Import history starts', date.today() - timedelta(days=365*3))
                    end = st.date_input('Import history ends (exclusive)', date.today(), max_value=date.today())
                    common = st.checkbox('I checked the symbols and rows; all values and price histories use one common currency.', key=f'import_confirm_{fingerprint}_{review_signature}')
                    apply = st.form_submit_button('Load prices and apply portfolio', type='primary')
                st.caption('This reconstructs a hypothetical historical portfolio from this mix, not your actual account returns. Shares are valued at the latest common closing date in the selected history, which may differ from your export date. No currency conversion is performed. Refresh clears the session.')
                if apply:
                    if not common:
                        st.error('Confirm the symbols, selected rows, and common currency first.')
                    else:
                        with st.spinner('Loading matching adjusted prices…'):
                            prices, fetched = fetch(tuple(table.Symbol), start, end, ppy)
                            prices = validate_prices(prices, periods_per_year=ppy)
                            values = table.set_index('Symbol').Amount.reindex(prices.columns)
                            if basis == 'Shares / units':
                                values = values * prices.iloc[-1]
                            if basis != 'Allocation weight' and values.sum() < 1:
                                raise ValueError('The imported portfolio must have a total value of at least 1 currency unit.')
                            if not all(math.isfinite(v) and 0 < v <= 1e12 for v in values) or values.sum() > 1e12:
                                raise ValueError('Imported position values exceed the supported range.')
                            st.session_state['imported_portfolio'] = dict(prices=prices, values=values, calendar=ppy, fetched=fetched,
                                review={"input_rows":len(frame),"excluded_rows":excluded,"duplicate_rows_combined":combined,
                                        "assets":len(table),"edited":bool(edit),"header_row":int(header)},
                                basis=basis, source=f'Imported {basis.lower()} · hypothetical history · Yahoo adjusted closes · valuation {prices.index[-1].date()}', token=sha256((repr(table.to_dict())+basis+fetched).encode()).hexdigest()[:16])
                        st.success('Portfolio applied. Review its allocation below.')
            except ValueError as exc:
                st.error(str(exc))
            except Exception:
                st.error('Could not load this portfolio. Check the export and symbols, or try again later. The last applied portfolio is retained.')
        loaded = st.session_state.get('imported_portfolio')
        if loaded and loaded['calendar'] == ppy:
            st.caption('Analysis uses the last applied import. File, row, or mapping edits take effect only after applying again.')
            return loaded
        if loaded:
            st.info('Apply the import again for the selected calendar.')
    return None
