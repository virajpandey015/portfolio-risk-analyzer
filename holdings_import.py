"""Broker-independent holdings CSV import. No accounts or credentials."""
import csv
import io
import math
import re
from hashlib import sha256
from datetime import date, timedelta
import pandas as pd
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
                basis = st.radio('What does that amount mean?', ['Position value', 'Shares / units', 'Allocation weight'], horizontal=True)
                comma = st.selectbox('Number format', ['1,234.56', '1.234,56']) == '1.234,56'
                selected = st.multiselect('Rows to include (exclude totals, cash, and unsupported positions)', list(range(len(frame))), default=list(range(len(frame))), format_func=lambda i: f'{i+1}: {frame.iloc[i][symbol]} · {frame.iloc[i][amount]}', key=f'rows_{fingerprint}_{header}')
                table = holdings_table(frame, symbol, amount, selected, comma)
                st.dataframe(table.assign(Weight=table.Amount / table.Amount.sum()) if basis != 'Shares / units' else table, hide_index=True)
                st.caption('Repeated symbols are combined. Use the price provider’s exact symbols, including exchange suffixes. Unavailable prices block the import; holdings are never silently dropped.')
                with st.form('apply_import'):
                    start = st.date_input('Import history starts', date.today() - timedelta(days=365*3))
                    end = st.date_input('Import history ends (exclusive)', date.today(), max_value=date.today())
                    common = st.checkbox('I checked the symbols and rows; all values and price histories use one common currency.')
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
