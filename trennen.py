"""Trennt den Gesang von der Begleitung (Modell UVR-MDX-NET-Inst_HQ_3, wie in Ultimate Vocal Remover).

Aufruf durch serve.js: python trennen.py <Modelldatei>
Eingabe:  Rohton, 16 Bit, stereo, 44100 Hz
Ausgabe:  nur der Gesang als Rohton, 16 Bit, mono, 22050 Hz, laufend in Stücken von rund 5,6 Sekunden
Braucht nur numpy und onnxruntime. Es wird nichts gespeichert.
"""
import os
import sys

import numpy as np
import onnxruntime as ort

N, HOP, BAENDER, FENSTER = 6144, 1024, 3072, 256
RAND = 8  # Fenster am Rand jedes Stücks, die nur als Umgebung dienen
AUSGLEICH = 1.022  # Lautstärke des Modells
SCHRITT = FENSTER - 2 * RAND


def main():
    roh = np.frombuffer(sys.stdin.buffer.read(), dtype="<i2")
    ton = roh[: len(roh) // 2 * 2].reshape(-1, 2).T.astype(np.float32) / 32768
    laenge = ton.shape[1]
    spitze = float(np.abs(ton).max()) if laenge else 0.0
    if not spitze:
        return
    ton *= 0.9 / spitze
    ton = np.pad(ton, ((0, 0), (N // 2, N)))
    anzahl = (ton.shape[1] - N) // HOP + 1
    hann = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N) / N)

    wahl = ort.SessionOptions()
    wahl.intra_op_num_threads = max(1, (os.cpu_count() or 4) - 2)
    modell = ort.InferenceSession(sys.argv[1], wahl, providers=["CPUExecutionProvider"])
    eingang = modell.get_inputs()[0].name

    def spektrum(von):
        werte = np.zeros((2, BAENDER, FENSTER), np.complex64)
        for k in range(FENSTER):
            i = von + k
            if 0 <= i < anzahl:
                werte[:, :, k] = np.fft.rfft(ton[:, i * HOP : i * HOP + N] * hann)[:, :BAENDER]
        return werte

    # Halbe Bandbreite genügt für die Tonhöhe: Rücktransformation gleich mit 22050 Hz.
    halb, hop = N // 2, HOP // 2
    fenster = hann[::2]
    gewicht = sum(np.roll(np.pad(fenster ** 2, (0, 0)), k * hop) for k in range(halb // hop))
    puffer = np.zeros((SCHRITT + 8) * hop + halb)
    offen = halb // 2  # das vorangestellte halbe Fenster wird nicht ausgegeben
    rest = laenge // 2
    for start in range(0, anzahl, SCHRITT):
        werte = spektrum(start - RAND)
        x = np.stack([werte[0].real, werte[0].imag, werte[1].real, werte[1].imag])[None].astype(np.float32)
        x[:, :, :3] = 0
        y = modell.run(None, {eingang: x})[0][0]
        begleitung = np.stack([y[0] + 1j * y[1], y[2] + 1j * y[3]]) * AUSGLEICH
        stimme = (werte - begleitung).mean(axis=0)
        for k in range(SCHRITT):
            s = np.append(stimme[: halb // 2, RAND + k], 0)
            puffer[k * hop : k * hop + halb] += np.fft.irfft(s, halb) / 2 * fenster
        fertig = puffer[: SCHRITT * hop] / np.resize(gewicht, SCHRITT * hop)
        puffer = np.concatenate([puffer[SCHRITT * hop :], np.zeros(SCHRITT * hop)])
        stueck = fertig[offen:][:rest]
        offen = 0
        rest -= len(stueck)
        sys.stdout.buffer.write((np.clip(stueck, -1, 1) * 32767).astype("<i2").tobytes())
        sys.stdout.buffer.flush()


main()
