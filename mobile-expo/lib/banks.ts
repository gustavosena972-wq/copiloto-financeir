// The bank apps whose notices the app can read. The same list is in modules/bank-notices (AndroidManifest.xml).
export const BANKS: { pkg: string; name: string }[] = [
  { pkg: 'com.nu.production', name: 'Nubank' },
  { pkg: 'com.itau', name: 'Itaú' },
  { pkg: 'com.bradesco', name: 'Bradesco' },
  { pkg: 'com.santander.app', name: 'Santander' },
  { pkg: 'br.com.bb.android', name: 'Banco do Brasil' },
  { pkg: 'br.com.gabba.Caixa', name: 'Caixa' },
  { pkg: 'br.gov.caixa.cartoes', name: 'Cartões Caixa' },
  { pkg: 'br.gov.caixa.tem', name: 'Caixa Tem' },
  { pkg: 'br.com.intermedium', name: 'Inter' },
  { pkg: 'com.c6bank.app', name: 'C6 Bank' },
  { pkg: 'com.picpay', name: 'PicPay' },
  { pkg: 'com.mercadopago.wallet', name: 'Mercado Pago' },
  { pkg: 'br.com.uol.ps.myaccount', name: 'PagBank' },
  { pkg: 'br.com.neon', name: 'Neon' },
  { pkg: 'br.com.sicredimobi.smart', name: 'Sicredi' },
  { pkg: 'br.com.sicredi.app', name: 'Sicredi X' },
  { pkg: 'br.com.sicoobnet', name: 'Sicoob' },
];
export const bankName = (pkg: string) => BANKS.find(b => b.pkg === pkg)?.name ?? 'Banco';
