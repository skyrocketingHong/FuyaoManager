import * as waves from 'distortion-waves';
import { createLoginWaveEngine } from 'manager-ui/motion/loginWave';
import { createLoginTransition } from 'manager-ui/motion/loginTransition';

export const { useLoginWave } = createLoginTransition(createLoginWaveEngine(waves), '.auth-layout', '#root');
