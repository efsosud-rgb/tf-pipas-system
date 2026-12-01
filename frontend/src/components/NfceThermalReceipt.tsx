import React from 'react';
import { SaleReceipt } from '../types';
import { Printer, CheckCircle, X } from 'lucide-react';

interface NfceThermalReceiptProps {
  receipt: SaleReceipt;
  onClose: () => void;
}

export const NfceThermalReceipt: React.FC<NfceThermalReceiptProps> = ({ receipt, onClose }) => {
  const handlePrint = () => window.print();

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-4 bg-slate-800 border-b border-slate-700 flex items-center justify-between no-print">
          <div className="flex items-center gap-2 text-emerald-400">
            <CheckCircle className="w-5 h-5" />
            <span className="font-semibold text-sm">Venda registrada</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="flex items-center gap-2 bg-gradient-to-r from-red-600 to-amber-500 hover:from-red-500 hover:to-amber-400 text-white px-4 py-2 rounded-xl text-sm font-semibold shadow-lg transition-all"
            >
              <Printer className="w-4 h-4" />
              Imprimir comprovante
            </button>
            <button
              onClick={onClose}
              aria-label="Fechar comprovante"
              className="bg-slate-700 hover:bg-slate-600 text-slate-300 px-3 py-2 rounded-xl text-sm"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 bg-slate-950 flex justify-center print:p-0 print:m-0 print:bg-white">
          <div className="thermal-receipt w-[320px] bg-white text-black p-4 text-[11px] font-mono leading-tight shadow-md border border-gray-300 print:w-full print:border-none print:shadow-none">
            <div className="text-center border-b border-dashed border-gray-400 pb-2 mb-2">
              <h2 className="font-bold text-sm tracking-wider">TF PIPAS</h2>
              <p>COMPROVANTE DE VENDA</p>
              <p className="mt-2 font-bold text-xs">DOCUMENTO NÃO FISCAL</p>
              <p className="text-[9px] text-gray-700">Registro comercial interno</p>
            </div>

            <div className="flex justify-between border-b border-dashed border-gray-400 pb-2 mb-2">
              <span>Número:</span>
              <span className="font-bold">{receipt.invoice_number}</span>
            </div>

            <div className="border-b border-dashed border-gray-400 pb-2 mb-2">
              <div className="flex justify-between font-bold border-b border-gray-300 pb-1 mb-1">
                <span>ITEM / DESCRIÇÃO</span>
                <span>QTD x UNIT</span>
              </div>
              {receipt.items.map((item, index) => (
                <div key={item.id || index} className="flex justify-between py-0.5 gap-2">
                  <div className="flex-1">
                    {String(index + 1).padStart(2, '0')} {item.product?.name || 'Produto'}
                  </div>
                  <div className="text-right whitespace-nowrap">
                    {item.quantity} x R$ {Number(item.unit_price).toFixed(2)}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-b border-dashed border-gray-400 pb-2 mb-2 space-y-1">
              <div className="flex justify-between">
                <span>Quantidade de itens:</span>
                <span>{receipt.items.reduce((sum, item) => sum + item.quantity, 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span>R$ {Number(receipt.subtotal).toFixed(2)}</span>
              </div>
              {receipt.discount > 0 && (
                <div className="flex justify-between text-red-600">
                  <span>Desconto:</span>
                  <span>- R$ {Number(receipt.discount).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-xs pt-1 border-t border-gray-300">
                <span>TOTAL:</span>
                <span>R$ {Number(receipt.total).toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-1">
                <span>Pagamento:</span>
                <span className="uppercase font-semibold">{receipt.payment_method}</span>
              </div>
              <div className="flex justify-between">
                <span>Valor recebido:</span>
                <span>R$ {Number(receipt.amount_paid).toFixed(2)}</span>
              </div>
              {receipt.change_amount > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Troco:</span>
                  <span>R$ {Number(receipt.change_amount).toFixed(2)}</span>
                </div>
              )}
            </div>

            <div className="text-center space-y-2 pt-1">
              <div className="text-left text-[9px]">
                <p>CLIENTE: {receipt.customer_name || 'Consumidor balcão'}</p>
                {receipt.customer_cpf && <p>CPF informado: {receipt.customer_cpf}</p>}
              </div>
              <p className="text-[9px]">Data: {new Date(receipt.created_at).toLocaleString('pt-BR')}</p>
              <p className="font-bold text-[10px] pt-2">ESTE COMPROVANTE NÃO SUBSTITUI DOCUMENTO FISCAL.</p>
              <p className="text-[9px] text-gray-500 font-sans italic">
                TF Pipas — comprovante interno de registro da venda
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
