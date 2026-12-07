from pathlib import Path
import pandas as pd
from streamlit.testing.v1 import AppTest
from notebook_tools import day_extremes, period_bounds
from holdings_import import detect_header, read_holdings

APP = Path(__file__).resolve().parents[1] / 'main.py'


def app():
    a = AppTest.from_file(APP, default_timeout=60).run()
    a.button(key='open_notebook').click().run()
    assert not a.exception
    return a


def test_header_suggestion_handles_preamble_and_manual_override():
    raw = b'Account positions\nExported today\nTicker;Value\nSPY;100\n'
    assert detect_header(raw) == 3
    assert read_holdings(raw, detect_header(raw)).iloc[0].tolist() == ['SPY', '100']
    assert detect_header(b'Asset,Amount\nSPY,100') == 1


def test_shortcuts_use_calendar_years_and_never_precede_available_data():
    index = pd.to_datetime(['2020-01-01', '2024-02-29'])
    assert period_bounds(index, 1) == (pd.Timestamp('2023-02-28').date(), pd.Timestamp('2024-02-29').date())
    assert period_bounds(index, 10) == period_bounds(index)


def test_extreme_days_pair_each_return_with_the_correct_date_and_value():
    r = pd.Series([.01, -.2, .3, -.1, 0, .05], index=pd.date_range('2024-01-01', periods=6))
    worst, best = day_extremes(r, 200)
    assert worst.index[0] == r.index[1]
    assert worst.iloc[0, 1] == -40
    assert best.index[0] == r.index[2]
    assert best.iloc[0, 1] == 60


def test_direct_import_entry_and_paste_preview_are_usable_without_a_file():
    a = AppTest.from_file(APP, default_timeout=60).run()
    a.button(key='landing_import').click().run()
    assert a.selectbox(key='source').value == 'Import portfolio'
    a.radio(key='import_entry').set_value('Paste CSV text').run()
    a.text_area(key='holdings_paste').set_value('Export\nTicker,Value\nSPY,6000\nIEF,4000').run()
    assert not a.exception
    assert not a.error
    assert any(x.label == 'Load prices and apply portfolio' for x in a.button)


def test_glossary_date_shortcuts_clear_pin_and_notes_survive_navigation():
    a = app()
    a.text_input(key='glossary_search').set_value('drawdown').run()
    assert any('A fall from an earlier' in x.value for x in a.markdown)
    next(x for x in a.button if x.label == 'Last year').click().run()
    assert not a.exception
    a.button(key='pin').click().run()
    assert a.button(key='clear_pin')
    a.button(key='clear_pin').click().run()
    assert not any(k.startswith('pinned_') for k in a.session_state.filtered_state)
    a.radio(key='view').set_value('Data & report').run()
    a.text_area(key='notes_editor').set_value('My hypothesis: <script>sample</script>').run()
    a.radio(key='view').set_value('Overview').run()
    a.radio(key='view').set_value('Data & report').run()
    assert not a.exception
    assert a.text_area(key='notes_editor').value == 'My hypothesis: <script>sample</script>'
