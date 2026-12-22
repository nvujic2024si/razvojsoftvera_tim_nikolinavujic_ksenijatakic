import { Pipe, PipeTransform } from '@angular/core';
import { formatMinuta } from '../utils';

// {{ 75 | trajanje }} -> "1 h 15 min"
@Pipe({
  name: 'trajanje'
})
export class TrajanjePipe implements PipeTransform {
  transform(minuta: number | null | undefined): string {
    return formatMinuta(minuta);
  }
}
