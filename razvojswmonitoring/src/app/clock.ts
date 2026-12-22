import { Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, timer } from 'rxjs';

// Jedan sat za celu aplikaciju: signal "now" se menja svake sekunde,
// pa se odbrojavanje i statusi termina sami osvežavaju u šablonu.
@Injectable({
  providedIn: 'root'
})
export class Clock {
  readonly now = toSignal(timer(0, 1000).pipe(map(() => Date.now())), { initialValue: Date.now() });
}
