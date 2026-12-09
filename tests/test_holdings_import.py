import pandas as pd
import pytest
from holdings_import import read_holdings, holdings_table


def test_broker_preamble_bom_and_duplicate_positions():
    raw = '\ufeffAccount summary\nSymbol,Market Value,Note\nSPY,"$1,200.50",one\nSPY,100,two\nIEF,200,three\n'.encode('utf-8')
    frame = read_holdings(raw, 2)
    table = holdings_table(frame, 'Symbol', 'Market Value', [0,1,2])
    assert table.Symbol.tolist() == ['SPY', 'IEF']
    assert table.Amount.tolist() == [1300.5, 200]


def test_european_export_and_explicit_footer_exclusion():
    frame = read_holdings('Ticker;Value\nVWRL.AS;1.234,56\nTotal;1.234,56'.encode())
    assert holdings_table(frame, 'Ticker', 'Value', [0], True).Amount.iloc[0] == 1234.56


@pytest.mark.parametrize('amount', ['-1', '(100)', 'NaN', 'inf', '1,23', '', '0', '1000000000001', '=1+1'])
def test_invalid_amounts_are_never_silently_coerced(amount):
    frame = pd.DataFrame({'Symbol':['SPY'], 'Value':[amount]})
    with pytest.raises(ValueError):
        holdings_table(frame, 'Symbol', 'Value', [0])


@pytest.mark.parametrize('raw', [b'', b'Symbol,Symbol\nSPY,1', b'Symbol,Value\nSPY,1,extra', b'hello'])
def test_invalid_tables_are_actionable(raw):
    with pytest.raises(ValueError):
        read_holdings(raw)


def test_no_multiple_tickers_in_one_row_or_same_column_mapping():
    f = pd.DataFrame({'Symbol':['SPY,QQQ'], 'Value':['1']})
    with pytest.raises(ValueError):
        holdings_table(f, 'Symbol', 'Value', [0])
    with pytest.raises(ValueError):
        holdings_table(f, 'Symbol', 'Symbol', [0])


def test_import_applies_actual_mix_to_app_and_preserves_value():
    from streamlit.testing.v1 import AppTest
    from data import demo_prices
    from pathlib import Path
    a = AppTest.from_file(Path(__file__).resolve().parents[1] / 'main.py', default_timeout=60).run()
    a.button(key='open_notebook').click().run()
    prices = demo_prices()
    a.session_state['imported_portfolio'] = dict(prices=prices, values=pd.Series([6000.,2000.,1000.,1000.], index=prices.columns), basis='Position value', calendar=252, fetched='2026-12-06T00:00:00+00:00', source='Imported test holdings', token='test')
    a.selectbox(key='source').select('Import portfolio').run()
    assert not a.exception
    assert not a.error
    assert a.number_input(key='capital_test').value == 10000
    equity = next(x for x in a.number_input if x.label == prices.columns[0])
    assert equity.value == 60
    a.radio(key='view').set_value('Data & report').run()
    assert not a.exception


@pytest.mark.parametrize('basis', ['Position value', 'Shares / units', 'Allocation weight'])
def test_csv_mapping_apply_and_failed_refresh_are_atomic(monkeypatch, basis):
    import streamlit as st
    import data
    from streamlit.testing.v1 import AppTest
    from pathlib import Path
    from data import demo_prices
    st.cache_data.clear()
    prices = demo_prices().iloc[:, :3].copy()
    prices.columns = ['SPY', 'IEF', 'GLD']
    class Upload:
        def getvalue(self):
            return b'Ticker,Market Value\nSPY,60\nIEF,30\nGLD,10\n'
    monkeypatch.setattr(st, 'file_uploader', lambda *args, **kwargs: Upload())
    def fetch(*args):
        return prices
    monkeypatch.setattr(data, 'fetch_prices', fetch)
    a = AppTest.from_file(Path(__file__).resolve().parents[1] / 'main.py', default_timeout=60).run()
    a.button(key='open_notebook').click().run()
    a.selectbox(key='source').select('Import portfolio').run()
    assert not a.exception
    next(x for x in a.radio if x.label == 'What does that amount mean?').set_value(basis).run()
    next(x for x in a.checkbox if x.label.startswith('I checked')).check().run()
    next(x for x in a.button if x.label == 'Load prices and apply portfolio').click().run()
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error, [e.value for e in a.error]
    result = a.session_state['imported_portfolio']
    expected = pd.Series([60.,30.,10.], index=prices.columns)
    if basis == 'Shares / units':
        expected *= prices.iloc[-1]
    pd.testing.assert_series_equal(result['values'], expected, check_names=False)
    assert len(a.metric) == 4
    saved = result['token']
    def fail(*args):
        raise ValueError('Provider unavailable')
    monkeypatch.setattr(data, 'fetch_prices', fail)
    st.cache_data.clear()
    next(x for x in a.button if x.label == 'Load prices and apply portfolio').click().run()
    assert not a.exception
    assert a.session_state['imported_portfolio']['token'] == saved
    assert len(a.metric) == 4
    assert any('Provider unavailable' in e.value for e in a.error)
    st.cache_data.clear()

def test_edit_review_collects_errors_and_excludes_only_explicit_rows():
    from holdings_import import review_edited_holdings
    edited = pd.DataFrame({"Holding row":[1,2,3,4],"Include":[True,True,True,False],
                           "Symbol":["SPY","IEF","","CASH"],"Amount":["bad","-1","100","0"]})
    review = review_edited_holdings(edited)
    assert review["table"] is None
    assert [x["Holding row"] for x in review["issues"]] == [1,2,3]
    assert review["excluded"] == 1
    edited.loc[0,["Symbol","Amount"]] = ["SPY","6000"]
    edited.loc[1,["Symbol","Amount"]] = ["IEF","4000"]
    edited.loc[2,"Include"] = False
    good = review_edited_holdings(edited)
    assert not good["issues"]
    assert good["table"].Symbol.tolist() == ["SPY","IEF"]
    assert good["table"].Amount.tolist() == [6000,4000]
    assert good["excluded"] == 2

def test_edited_duplicates_and_european_amounts_are_combined_after_validation():
    from holdings_import import review_edited_holdings
    edited = pd.DataFrame({"Holding row":[1,2],"Include":[True,True],
                           "Symbol":[" vwrl.as ","VWRL.AS"],"Amount":["1.234,56","100,00"]})
    result = review_edited_holdings(edited,True)
    assert result["table"].Symbol.tolist() == ["VWRL.AS"]
    assert result["table"].Amount.iloc[0] == pytest.approx(1334.56)
    assert result["combined"] == 1

def test_cleaned_csv_roundtrips_tiny_share_amounts_without_scientific_notation():
    from holdings_import import cleaned_holdings_csv, read_holdings, holdings_table
    table = pd.DataFrame({"Symbol":["SPY","IEF"],"Amount":[1e-10,1234.56]})
    raw = cleaned_holdings_csv(table,"Shares / units")
    assert b"1e-10" not in raw
    assert b"Shares" in raw
    frame = read_holdings(raw)
    restored = holdings_table(frame,"Symbol","Shares",[0,1])
    pd.testing.assert_frame_equal(restored,table)

def test_edit_review_rejects_all_excluded_and_invalid_inclusion_flags():
    from holdings_import import review_edited_holdings
    edited = pd.DataFrame({"Holding row":[1],"Include":[False],"Symbol":["SPY"],"Amount":["100"]})
    assert review_edited_holdings(edited)["issues"]
    edited["Include"] = ["yes"]
    assert review_edited_holdings(edited)["table"] is None

def test_corrected_import_applies_only_valid_positions_and_requires_fresh_confirmation(monkeypatch):
    import streamlit as st
    import data
    from streamlit.testing.v1 import AppTest
    from pathlib import Path
    from data import demo_prices
    st.cache_data.clear()
    prices = demo_prices().iloc[:,:2].copy()
    prices.columns = ["SPY","IEF"]
    calls = []
    class Upload:
        def getvalue(self):
            return b"Ticker,Value\\nBROKEN,?\\nIEF,4000\\nCASH,0\\n".replace(b"\\n",b"\n")
    monkeypatch.setattr(st,"file_uploader",lambda *args,**kwargs:Upload())
    amount = [6000]
    def edit(frame,*args,**kwargs):
        if "Include" not in frame.columns:
            return frame
        result = frame.copy()
        result["Symbol"] = ["SPY","IEF","CASH"]
        result["Amount"] = [str(amount[0]),"4000","0"]
        result["Include"] = [True,True,False]
        return result
    monkeypatch.setattr(st,"data_editor",edit)
    def fetch(tickers,*args):
        calls.append(tuple(tickers))
        return prices
    monkeypatch.setattr(data,"fetch_prices",fetch)
    a = AppTest.from_file(Path(__file__).resolve().parents[1]/"main.py",default_timeout=90).run()
    a.button(key="open_notebook").click().run()
    a.selectbox(key="source").select("Import portfolio").run()
    next(x for x in a.checkbox if x.label=="Edit symbols and amounts before applying").check().run()
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error, [e.value for e in a.error]
    next(x for x in a.checkbox if x.label.startswith("I checked")).check().run()
    next(x for x in a.button if x.label=="Load prices and apply portfolio").click().run()
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error, [e.value for e in a.error]
    assert calls == [("SPY","IEF")]
    saved = a.session_state["imported_portfolio"]
    assert saved["values"].tolist() == [6000,4000]
    assert saved["review"]["excluded_rows"] == 1
    assert saved["review"]["edited"] is True
    amount[0] = 7000
    a.run()
    assert not next(x for x in a.checkbox if x.label.startswith("I checked")).value
    assert a.session_state["imported_portfolio"]["values"].tolist() == [6000,4000]
    assert calls == [("SPY","IEF")]
    st.cache_data.clear()
