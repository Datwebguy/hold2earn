// Simulates (no funds, no tx) a $5 USDC -> stock swap through the Slipstream router on live Base. Run: node scripts/sim-swap.js
const {createPublicClient,http,parseAbi,keccak256,encodeAbiParameters,pad,toHex,encodeFunctionData}=require('viem');
const {base}=require('viem/chains');
const c=createPublicClient({chain:base,transport:http('https://mainnet.base.org')});
const USDC='0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', R='0x9Ee35Bf1bd69a03c6F0393582030fCe8Bb93D418';
const me='0x1111111111111111111111111111111111111111';
const slotBal=keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'}],[me,9n]));
const inner=keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'}],[me,10n]));
const slotAllow=keccak256(encodeAbiParameters([{type:'address'},{type:'bytes32'}],[R,inner]));
const v=(n)=>pad(toHex(n),{size:32});
(async()=>{
  const stock='0xb200000000000000000000000D3176ee4af1102d'; // placeholder, replaced below
  const {tokens}=await (await fetch('https://api.coinbase.com/v1/tokenized-stocks?page_size=500')).json();
  const F='0x9CB220581b91b0C83223012FE69688b92aD07a76';
  let best;
  for(const t of tokens.slice(0,60)) for(const ts of [100,200,50,10,1]){
    let p; try{p=await c.readContract({address:F,abi:parseAbi(['function getPool(address,address,int24) view returns (address)']),functionName:'getPool',args:[USDC,t.contract_address,ts]})}catch{continue}
    if(p==='0x0000000000000000000000000000000000000000')continue;
    const L=await c.readContract({address:p,abi:parseAbi(['function liquidity() view returns (uint128)']),functionName:'liquidity'});
    if(L>0n&&(!best||L>best.L))best={t,ts,p,L};
  }
  console.log('pool',best.t.symbol,best.ts,best.p);
  const data=encodeFunctionData({abi:parseAbi(['function exactInputSingle((address tokenIn,address tokenOut,int24 tickSpacing,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256)']),functionName:'exactInputSingle',args:[{tokenIn:USDC,tokenOut:best.t.contract_address,tickSpacing:best.ts,recipient:me,deadline:BigInt(Math.floor(Date.now()/1000)+1200),amountIn:5_000_000n,amountOutMinimum:0n,sqrtPriceLimitX96:0n}]});
  const r=await c.call({account:me,to:R,data,stateOverride:[{address:USDC,stateDiff:[{slot:slotBal,value:v(5_000_000n)},{slot:slotAllow,value:v(5_000_000n)}]}]});
  console.log('out (stock units, 8dp):',BigInt(r.data).toString(),best.t.symbol);
})().catch(e=>console.log('ERR',(e.shortMessage||e.message).slice(0,300)));
