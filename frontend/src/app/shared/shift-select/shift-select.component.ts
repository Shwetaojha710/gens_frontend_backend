import { CommonModule } from '@angular/common';
import { Component, EventEmitter, forwardRef, Input, Output } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { NgSelectModule } from '@ng-select/ng-select';
import { ShiftDropdownOption } from '../utils/shift-option.util';

@Component({
  selector: 'app-shift-select',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './shift-select.component.html',
  styleUrl: './shift-select.component.css',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => ShiftSelectComponent),
      multi: true,
    },
  ],
})
export class ShiftSelectComponent implements ControlValueAccessor {
  @Input() items: ShiftDropdownOption[] | any[] = [];
  @Input() placeholder = 'Select shift';
  @Input() disabled: boolean | string = false;
  @Output() changed = new EventEmitter<string | null>();

  value: string | null = null;
  formDisabled = false;

  private onChange: (value: string | null) => void = () => {};
  private onTouched: () => void = () => {};

  get isDisabled(): boolean {
    return this.formDisabled || this.disabled === true || this.disabled === 'true';
  }

  writeValue(value: string | null): void {
    this.value = value || null;
  }

  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.formDisabled = isDisabled;
  }

  onSelect(value: string | null): void {
    this.value = value || null;
    this.onChange(this.value);
    this.onTouched();
    this.changed.emit(this.value);
  }

  markTouched(): void {
    this.onTouched();
  }
}
