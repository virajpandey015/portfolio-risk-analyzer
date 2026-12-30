export const startingCash=10000;
export const maxPositions=8;
const unit=10000;
const openingBalance=startingCash*unit;
const maxQuoteAge=20*60;

export function paperBook(){
 return {cash:openingBalance,realized:0,positions:new Map(),trades:[]};
}

export function quoteStatus(quote,now=Date.now()/1000){
 if(!quote?.openTime||!quote.closeTime)return 'Session unknown';
 if(now<quote.openTime||now>=quote.closeTime)return 'Regular session closed';
 if(quote.time<quote.openTime||quote.time>now+30||now-quote.time>maxQuoteAge)return 'Waiting for a recent quote';
 return 'Regular session open';
}

export function canFill(quote,now){
 return quote?.currency==='USD'&&['EQUITY','ETF'].includes(quote.kind)&&quoteStatus(quote,now)==='Regular session open';
}

export function trade(book,side,quote,shares,now=Date.now()/1000){
 if(!Number.isSafeInteger(shares)||shares<1||shares>1000000)throw Error('Enter a whole number of shares from 1 to 1,000,000.');
 if(side!=='buy'&&side!=='sell')throw Error('Choose Buy or Sell.');
 if(!canFill(quote,now))throw Error('Practice orders need a recent USD stock or ETF quote during its regular session.');
 const execution=Math.round(quote.price*unit),value=execution*shares;
 if(!Number.isSafeInteger(value)||value<=0)throw Error('This quote cannot be used for a practice order.');
 const position=book.positions.get(quote.symbol)||{shares:0,cost:0,last:quote};
 if(side==='buy'){
  if(value>book.cash)throw Error('This practice order exceeds your available cash.');
  if(!position.shares&&book.positions.size>=maxPositions)throw Error('Close a position before opening a ninth one.');
  book.cash-=value;
  book.positions.set(quote.symbol,{shares:position.shares+shares,cost:position.cost+value,last:quote});
 }else{
  if(shares>position.shares)throw Error('You can sell only shares you already hold.');
  const basis=Math.round(position.cost*(shares/position.shares));
  book.cash+=value;
  book.realized+=value-basis;
  if(shares===position.shares)book.positions.delete(quote.symbol);
  else book.positions.set(quote.symbol,{shares:position.shares-shares,cost:position.cost-basis,last:quote});
 }
 const fill={side,symbol:quote.symbol,shares,price:execution/unit,value:value/unit,time:now,quoteTime:quote.time};
 book.trades.unshift(fill);
 return fill;
}

export function balance(book,quotes){
 let holdings=0,unrealized=0;
 const positions=Array.from(book.positions,([symbol,position])=>{
  const quote=quotes.get(symbol);
  const mark=quote?.currency==='USD'&&quote.time>=position.last.time?quote:position.last;
  const value=Math.round(mark.price*unit)*position.shares;
  holdings+=value;
  unrealized+=value-position.cost;
  return {symbol,shares:position.shares,average:position.cost/position.shares/unit,price:mark.price,
   value:value/unit,result:(value-position.cost)/unit,time:mark.time};
 });
 const total=book.cash+holdings;
 return {cash:book.cash/unit,holdings:holdings/unit,total:total/unit,result:(total-openingBalance)/unit,
  realized:book.realized/unit,unrealized:unrealized/unit,positions};
}
