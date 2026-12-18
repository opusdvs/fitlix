# GitHub Actions подключается по SSH только внутри WireGuard.
resource "twc_firewall_rule" "wireguard" {
  firewall_id = twc_firewall.fitlix.id
  direction   = "ingress"
  protocol    = "udp"
  port        = "51820"
  cidr        = "0.0.0.0/0"
}
