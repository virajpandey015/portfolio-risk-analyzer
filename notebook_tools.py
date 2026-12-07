"""Small, transparent conveniences around the research workflow."""
import pandas as pd
import streamlit as st

GLOSSARY = {
    'Annualized growth': 'The compounded historical growth expressed as a yearly rate. Short samples can produce misleading annualized figures.',
    'Volatility': 'How widely daily returns varied, scaled to a year. It measures historical movement, including gains, rather than every kind of risk.',
    'Drawdown': 'A fall from an earlier portfolio peak. Recovery means reaching that peak again within the selected history.',
    'Risk contribution': 'How much each holding contributes to modeled volatility at the latest weights. Its share of risk can differ from its share of money.',
    'Correlation': 'How two assets moved together in this sample, from −1 to +1. Relationships can change.',
    'VaR': 'A historical one-day loss threshold at the chosen confidence level. Losses can exceed it.',
    'Expected shortfall': 'The average of the worst historical losses in the selected tail. It is sensitive to how much history is available.',
    'Sharpe ratio': 'Historical average excess return divided by volatility, scaled to a year. It depends on the chosen risk-free rate.',
    'Rebalancing': 'Trading back toward the starting allocation. The selected policy and trading costs change the historical path.',
    'Basis points': 'One basis point is 0.01%. A cost of 10 basis points is 0.10% per dollar traded.',
    'Adjusted prices': 'Historical prices adjusted by the provider for corporate actions. They need checking and a common currency.',
    'Resampling': 'Reusing blocks of observed daily returns to explore hypothetical paths. It cannot include market conditions absent from the sample.',
}


def period_bounds(index, years=None):
    end = pd.Timestamp(index[-1])
    start = pd.Timestamp(index[0]) if years is None else max(pd.Timestamp(index[0]), end - pd.DateOffset(years=years))
    return start.date(), end.date()


def date_shortcuts(index, key):
    def choose(years):
        st.session_state[key] = period_bounds(index, years)
    cols = st.columns(3)
    for col, label, years in zip(cols, ['Last year', 'Last 3 years', 'All history'], [1, 3, None]):
        col.button(label, key=f'{key}_quick_{years}', on_click=choose, args=(years,), width='stretch')


def source_shortcuts():
    with st.expander('Start here · data & help'):
        st.write('Bring holdings from another site, load market history, or explore the invented example.')
        cols = st.columns(3)
        for col, label, mode in zip(cols, ['Import my portfolio', 'Load market history', 'Try the demo'], ['Import portfolio', 'Market data', 'Demo data']):
            col.button(label, key=f'go_{mode}', on_click=lambda m=mode: st.session_state.update(source=m), width='stretch')
        query = st.text_input('Find a term', placeholder='Try drawdown, volatility, or VaR', key='glossary_search').strip().casefold()
        if query:
            matches = [(term, body) for term, body in GLOSSARY.items() if query in (term+' '+body).casefold()]
            for term, body in matches:
                st.markdown(f'**{term}** — {body}')
            if not matches:
                st.caption('No matching term. Try a shorter word.')
        else:
            st.caption('Search above for plain-language definitions of the measures used here.')


def day_extremes(returns, value):
    frame = pd.DataFrame({'Daily return': returns, 'Change on starting value': returns * value})
    return frame.nsmallest(5, 'Daily return'), frame.nlargest(5, 'Daily return')


def research_notes():
    with st.expander('Your research notes'):
        st.caption('Write your question, assumptions, and what surprised you. Notes stay in this session and are included in the research pack. Download before refreshing.')
        def keep():
            st.session_state['_research_notes'] = st.session_state['notes_editor']
        st.text_area('Notes for this notebook', value=st.session_state.get('_research_notes', ''), max_chars=4000, height=140, key='notes_editor', on_change=keep)
