# ClickThePal ECS Deployment Guide

## Prerequisites
- AWS CLI configured with appropriate credentials
- Docker installed and running
- VPC with at least 2 subnets
- Security group allowing inbound traffic on ports 80 and 8787

## Step-by-Step Deployment

### 1. Setup IAM Roles

Create the ECS task execution role:
```bash
aws iam create-role --role-name ecsTaskExecutionRole \
  --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{
      "Effect": "Allow",
      "Principal": {"Service": "ecs-tasks.amazonaws.com"},
      "Action": "sts:AssumeRole"
    }]
  }'

aws iam attach-role-policy --role-name ecsTaskExecutionRole \
  --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy

aws iam attach-role-policy --role-name ecsTaskExecutionRole \
  --policy-arn arn:aws:iam::aws:policy/AmazonSSMReadOnlyAccess
```

Create the task role for S3 access:
```bash
aws iam create-role --role-name clickthepal-task-role \
  --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{
      "Effect": "Allow",
      "Principal": {"Service": "ecs-tasks.amazonaws.com"},
      "Action": "sts:AssumeRole"
    }]
  }'

aws iam put-role-policy --role-name clickthepal-task-role \
  --policy-name S3Access \
  --policy-document '{
    "Version": "2012-10-17",
    "Statement": [{
      "Effect": "Allow",
      "Action": ["s3:*"],
      "Resource": ["arn:aws:s3:::rishuwednikita/*", "arn:aws:s3:::rishuwednikita"]
    }]
  }'
```

### 2. Setup Infrastructure
```bash
./setup-infrastructure.sh
```

This will:
- Create ECS cluster
- Create CloudWatch log groups
- Store secrets in SSM Parameter Store
- Update task definition with your AWS account ID

### 3. Update Configuration

Edit `ecs-task-definition-updated.json` and replace:
- `YOUR_DOMAIN` with your actual domain or ALB DNS

Edit `deploy.sh` and replace:
- `YOUR_DOMAIN` in the frontend build arg with your API endpoint

### 4. Build and Push Docker Images
```bash
./deploy.sh
```

This will:
- Create ECR repositories
- Build Docker images for backend and frontend
- Push images to ECR

### 5. Get Network Configuration

Find your VPC and subnets:
```bash
# Get default VPC
aws ec2 describe-vpcs --filters "Name=isDefault,Values=true" --query 'Vpcs[0].VpcId' --output text

# Get subnets
aws ec2 describe-subnets --filters "Name=vpc-id,Values=YOUR_VPC_ID" --query 'Subnets[*].SubnetId' --output text
```

Create security group:
```bash
VPC_ID="your-vpc-id"
SG_ID=$(aws ec2 create-security-group \
  --group-name clickthepal-sg \
  --description "Security group for ClickThePal ECS" \
  --vpc-id $VPC_ID \
  --query 'GroupId' --output text)

# Allow HTTP
aws ec2 authorize-security-group-ingress --group-id $SG_ID --protocol tcp --port 80 --cidr 0.0.0.0/0

# Allow backend port
aws ec2 authorize-security-group-ingress --group-id $SG_ID --protocol tcp --port 8787 --cidr 0.0.0.0/0

# Allow all outbound
aws ec2 authorize-security-group-egress --group-id $SG_ID --protocol -1 --cidr 0.0.0.0/0
```

### 6. Create ECS Service

Edit `create-ecs-service.sh` and update:
- `VPC_ID`
- `SUBNET_1` and `SUBNET_2`
- `SECURITY_GROUP`

Then run:
```bash
./create-ecs-service.sh
```

### 7. Get Service URL

```bash
# Get task public IP
aws ecs list-tasks --cluster clickthepal-cluster --service-name clickthepal-service --region us-east-1 --query 'taskArns[0]' --output text | xargs -I {} aws ecs describe-tasks --cluster clickthepal-cluster --tasks {} --region us-east-1 --query 'tasks[0].attachments[0].details[?name==`networkInterfaceId`].value' --output text | xargs -I {} aws ec2 describe-network-interfaces --network-interface-ids {} --query 'NetworkInterfaces[0].Association.PublicIp' --output text
```

Access your app at: `http://<PUBLIC_IP>`

## Optional: Setup Application Load Balancer

For production, use an ALB:

```bash
# Create target groups
aws elbv2 create-target-group \
  --name clickthepal-backend-tg \
  --protocol HTTP \
  --port 8787 \
  --vpc-id $VPC_ID \
  --target-type ip \
  --health-check-path /api/events

aws elbv2 create-target-group \
  --name clickthepal-frontend-tg \
  --protocol HTTP \
  --port 80 \
  --vpc-id $VPC_ID \
  --target-type ip

# Create ALB
aws elbv2 create-load-balancer \
  --name clickthepal-alb \
  --subnets $SUBNET_1 $SUBNET_2 \
  --security-groups $SG_ID

# Add listeners and rules as needed
```

## Updating the Application

To deploy updates:
```bash
./deploy.sh
./create-ecs-service.sh  # This will force new deployment
```

## Monitoring

View logs:
```bash
# Backend logs
aws logs tail /ecs/clickthepal-backend --follow

# Frontend logs
aws logs tail /ecs/clickthepal-frontend --follow
```

## Troubleshooting

Check service status:
```bash
aws ecs describe-services --cluster clickthepal-cluster --services clickthepal-service --region us-east-1
```

Check task status:
```bash
aws ecs list-tasks --cluster clickthepal-cluster --service-name clickthepal-service --region us-east-1
```

View task details:
```bash
TASK_ARN=$(aws ecs list-tasks --cluster clickthepal-cluster --service-name clickthepal-service --region us-east-1 --query 'taskArns[0]' --output text)
aws ecs describe-tasks --cluster clickthepal-cluster --tasks $TASK_ARN --region us-east-1
```
