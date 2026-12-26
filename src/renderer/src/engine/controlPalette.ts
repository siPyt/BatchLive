import type { FbBlockType } from './types'

export interface PaletteItem {
  label: string
  name: string
  create: { type: 'PID' | 'AI' | 'AO' | 'DI' | 'DO' | 'MOTOR' | 'VALVE' } | { type: 'FB'; fbType: FbBlockType }
}

/** Trainer palette names for the subset that creates executable sandbox modules. */
export const PALETTE: { group: string; items: PaletteItem[] }[] = [
  {
    group: 'I/O Blocks',
    items: [
      { label: 'AI', name: 'Analog Input', create: { type: 'AI' } },
      { label: 'AO', name: 'Analog Output', create: { type: 'AO' } },
      { label: 'DI', name: 'Discrete Input', create: { type: 'DI' } },
      { label: 'DO', name: 'Discrete Output', create: { type: 'DO' } },
      { label: 'ALARM', name: 'Alarm Detection', create: { type: 'FB', fbType: 'ALARM' } },
      { label: 'MAI', name: 'Multiple Analog Input', create: { type: 'FB', fbType: 'MAI' } },
      { label: 'FFMDI', name: 'H1 Carrier Multiple Discrete Input', create: { type: 'FB', fbType: 'FFMDI' } },
      { label: 'FFMDO', name: 'H1 Carrier Multiple Discrete Output', create: { type: 'FB', fbType: 'FFMDO' } },
      { label: 'PIN', name: 'Pulse Input', create: { type: 'FB', fbType: 'PIN' } }
    ]
  },
  {
    group: 'Math Blocks',
    items: [
      { label: 'ABS', name: 'Absolute Value', create: { type: 'FB', fbType: 'ABS' } },
      { label: 'ADD', name: 'Add', create: { type: 'FB', fbType: 'ADD' } },
      { label: 'ARITH', name: 'Arithmetic', create: { type: 'FB', fbType: 'ARITH' } },
      { label: 'CMP', name: 'Comparator', create: { type: 'FB', fbType: 'CMP' } },
      { label: 'DIV', name: 'Divide', create: { type: 'FB', fbType: 'DIV' } },
      { label: 'INT', name: 'Integrator', create: { type: 'FB', fbType: 'INT' } },
      { label: 'MLTY', name: 'Multiply', create: { type: 'FB', fbType: 'MLTY' } },
      { label: 'SUB', name: 'Subtract', create: { type: 'FB', fbType: 'SUB' } }
    ]
  },
  {
    group: 'Timer/Counter Blocks',
    items: [
      { label: 'CTR', name: 'Counter', create: { type: 'FB', fbType: 'CTR' } },
      { label: 'DTE', name: 'Date Time Event', create: { type: 'FB', fbType: 'DTE' } },
      { label: 'OND', name: 'On-delay Timer', create: { type: 'FB', fbType: 'OND' } },
      { label: 'OFFD', name: 'Off-delay Timer', create: { type: 'FB', fbType: 'OFFD' } },
      { label: 'RET', name: 'Retentive Timer', create: { type: 'FB', fbType: 'RET' } },
      { label: 'TP', name: 'Timed Pulse', create: { type: 'FB', fbType: 'TP' } }
    ]
  },
  {
    group: 'Logical Blocks',
    items: [
      { label: 'ACT', name: 'Action', create: { type: 'FB', fbType: 'ACT' } },
      { label: 'AND', name: 'And', create: { type: 'FB', fbType: 'AND' } },
      { label: 'BDE', name: 'Bi-directional Edge Trigger', create: { type: 'FB', fbType: 'BDE' } },
      { label: 'BFI', name: 'Boolean Fan Input', create: { type: 'FB', fbType: 'BFI' } },
      { label: 'BFO', name: 'Boolean Fan Output', create: { type: 'FB', fbType: 'BFO' } },
      { label: 'CND', name: 'Condition', create: { type: 'FB', fbType: 'CND' } },
      { label: 'MLTX', name: 'Multiplexer', create: { type: 'FB', fbType: 'MLTX' } },
      { label: 'NDE', name: 'Negative Edge Trigger', create: { type: 'FB', fbType: 'NDE' } },
      { label: 'NOT', name: 'Not', create: { type: 'FB', fbType: 'NOT' } },
      { label: 'OR', name: 'Or', create: { type: 'FB', fbType: 'OR' } },
      { label: 'PDE', name: 'Positive Edge Trigger', create: { type: 'FB', fbType: 'PDE' } },
      { label: 'RS', name: 'Reset/Set Flip-flop', create: { type: 'FB', fbType: 'RS' } },
      { label: 'SR', name: 'Set/Reset Flip-flop', create: { type: 'FB', fbType: 'SR' } }
    ]
  },
  {
    group: 'Analog Control Blocks',
    items: [
      { label: 'PID', name: 'PID', create: { type: 'PID' } },
      { label: 'BG', name: 'Bias/Gain', create: { type: 'FB', fbType: 'BG' } },
      { label: 'CALC', name: 'Calculation/Logic', create: { type: 'FB', fbType: 'CALC' } },
      { label: 'CTLSL', name: 'Control Selector', create: { type: 'FB', fbType: 'CTLSL' } },
      { label: 'DT', name: 'Deadtime', create: { type: 'FB', fbType: 'DT' } },
      { label: 'FLTR', name: 'Filter', create: { type: 'FB', fbType: 'FLTR' } },
      { label: 'INSEL', name: 'Input Selector', create: { type: 'FB', fbType: 'INSEL' } },
      { label: 'ISELX', name: 'Fieldbus Input Selector Extended', create: { type: 'FB', fbType: 'ISELX' } },
      { label: 'LE', name: 'Lab Entry', create: { type: 'FB', fbType: 'LE' } },
      { label: 'LL', name: 'Lead/Lag', create: { type: 'FB', fbType: 'LL' } },
      { label: 'LIM', name: 'Limit', create: { type: 'FB', fbType: 'LIM' } },
      { label: 'MANLD', name: 'Manual Loader', create: { type: 'FB', fbType: 'MANLD' } },
      { label: 'RAMP', name: 'Ramp', create: { type: 'FB', fbType: 'RAMP' } },
      { label: 'RTLM', name: 'Rate Limit', create: { type: 'FB', fbType: 'RTLM' } },
      { label: 'RTO', name: 'Ratio', create: { type: 'FB', fbType: 'RTO' } },
      { label: 'SCLR', name: 'Scaler', create: { type: 'FB', fbType: 'SCLR' } },
      { label: 'SGCR', name: 'Signal Characterizer', create: { type: 'FB', fbType: 'SGCR' } },
      { label: 'SGGN', name: 'Signal Generator', create: { type: 'FB', fbType: 'SGGN' } },
      { label: 'SGSL', name: 'Signal Selector', create: { type: 'FB', fbType: 'SGSL' } },
      { label: 'SPLTR', name: 'Splitter', create: { type: 'FB', fbType: 'SPLTR' } }
    ]
  }
]
