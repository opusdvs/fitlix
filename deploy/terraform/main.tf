terraform {
  required_providers {
    twc = {
      source  = "tf.timeweb.cloud/timeweb-cloud/timeweb-cloud"
      version = "1.8.9"
    }
  }
}

variable "work_ipv4" {
  description = "Публичный IPv4 машины work для административного доступа по SSH."
  type        = string

  validation {
    condition     = can(cidrnetmask("${var.work_ipv4}/32"))
    error_message = "Укажите один IPv4-адрес без маски."
  }
}

variable "host_check_nonce" {
  description = "Случайное значение для проверки ключа хоста при первом подключении."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[0-9a-f]{64}$", var.host_check_nonce))
    error_message = "Для нового сервера сгенерируйте 32 байта в hex-формате."
  }
}

data "twc_projects" "services" {
  name = "services"
}

data "twc_ssh_keys" "admin" {
  name = "fitlix-admin"

  lifecycle {
    postcondition {
      condition     = split(" ", self.body)[1] == split(" ", file(pathexpand("~/.ssh/id_ed25519.pub")))[1]
      error_message = "Ключ fitlix-admin в Timeweb Cloud не совпадает с локальным id_ed25519.pub."
    }
  }
}

data "twc_os" "ubuntu" {
  family  = "linux"
  name    = "ubuntu"
  version = "26.04"
}

data "twc_presets" "cloud_30" {
  location          = "ru-1"
  description_short = "Cloud-30"
  cpu               = 1
  ram               = 2048
  disk              = 30720

  lifecycle {
    postcondition {
      condition     = self.id == "2449" && self.price <= 1940
      error_message = "Проверьте ID и стоимость тарифа Cloud-30 в Timeweb Cloud."
    }
  }
}

resource "twc_floating_ip" "fitlix" {
  availability_zone = "spb-3"
  comment           = "Fitlix"
}

resource "twc_server" "fitlix" {
  name              = "fitlix"
  hostname          = "fitlix"
  project_id        = data.twc_projects.services.id
  os_id             = data.twc_os.ubuntu.id
  preset_id         = data.twc_presets.cloud_30.id
  availability_zone = twc_floating_ip.fitlix.availability_zone
  floating_ip_id    = twc_floating_ip.fitlix.id

  ssh_keys_ids              = [data.twc_ssh_keys.admin.id]
  is_root_password_required = false

  # Проверка первого подключения через канал Timeweb. Настройки ОС не меняем.
  cloud_init = <<-INIT
    #!/bin/sh
    set -eu
    umask 077
    key=$(cut -d ' ' -f 2 /etc/ssh/ssh_host_ed25519_key.pub)
    printf '%s\n' '${var.host_check_nonce}' "$key" | sha256sum > /run/fitlix-host-check
  INIT
}

resource "twc_firewall" "fitlix" {
  name = "fitlix-vps"

  link {
    type = "server"
    id   = twc_server.fitlix.id
  }

  lifecycle {
    postcondition {
      condition     = self.policy == "DROP"
      error_message = "У группы fitlix-vps должна быть политика DROP."
    }
  }
}

resource "twc_firewall_rule" "ssh" {
  firewall_id = twc_firewall.fitlix.id
  direction   = "ingress"
  protocol    = "tcp"
  port        = "22"
  cidr        = "${var.work_ipv4}/32"
}

output "server_id" {
  value = twc_server.fitlix.id
}

output "public_ipv4" {
  value = twc_floating_ip.fitlix.ip
}
