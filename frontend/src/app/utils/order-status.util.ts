export function getOrderStatusLabel(status: string): string {
  switch (status) {
    case 'InQueue': return 'Sırada';
    case 'Cutting': return 'Kesimde';
    case 'Completed': return 'Tamamlandı';
    case 'Shipped': return 'Sevk Edildi';
    default: return status;
  }
}

export function getOrderStatusClass(status: string): string {
  switch (status) {
    case 'InQueue': return 'queue';
    case 'Cutting': return 'cutting';
    case 'Completed': return 'ok';
    case 'Shipped': return 'shipped';
    default: return '';
  }
}