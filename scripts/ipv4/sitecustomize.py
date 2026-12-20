# Même réglage que server/ipv4.mjs pour l'analyse vidéo (Python, lancée par server/mirror.mjs) : IPv4 d'abord.
import socket
_avant = socket.getaddrinfo
def _ipv4_dabord(*a, **k):
    return sorted(_avant(*a, **k), key=lambda r: r[0] != socket.AF_INET)
socket.getaddrinfo = _ipv4_dabord
